import os
from datetime import datetime, timezone

import pdfplumber

from celery_app import celery_app
from database import (
    SessionLocal,
    Lease,
    LeaseDocument,
    DocumentChunk,
    DocumentProcessingRun,
)
from extraction import extract_lease_abstract
from chunking import chunk_text
from embeddings import embed_texts
from ocr import (
    page_needs_ocr,
    render_page_to_image,
    ocr_page_with_tesseract,
)
from resolved_service import recompute_resolved


def utc_now():
    """Return a timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


@celery_app.task(bind=True, max_retries=2)
def process_lease_document(
    self,
    document_id: int,
    file_path: str,
    processing_run_id: int | None = None,
):
    """
    Process a lease document.

    A single DocumentProcessingRun represents one logical run.
    Celery retries reuse the same processing-run record.

    Maximum attempts: three (initial attempt + two retries).
    """

    db = None
    chunks_created = 0

    try:
        # 1. Load document and processing run
        db = SessionLocal()

        doc = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.id == document_id)
            .first()
        )

        if doc is None:
            raise ValueError(
                f"LeaseDocument {document_id} not found."
            )

        lease_id = doc.lease_id

        if lease_id is None:
            raise ValueError(
                f"LeaseDocument {document_id} has no lease_id."
            )

        # Compatibility fallback for older task callers.
        if processing_run_id is None:
            processing_run = DocumentProcessingRun(
                document_id=document_id,
                status="processing",
                attempt_number=1,
                started_at=utc_now(),
                completed_at=None,
                error_message=None,
                chunks_created=None,
            )

            db.add(processing_run)
            db.commit()
            db.refresh(processing_run)

            processing_run_id = processing_run.id

        else:
            processing_run = (
                db.query(DocumentProcessingRun)
                .filter(
                    DocumentProcessingRun.id == processing_run_id,
                    DocumentProcessingRun.document_id == document_id,
                )
                .first()
            )

            if processing_run is None:
                raise ValueError(
                    f"Processing run {processing_run_id} "
                    f"was not found for document {document_id}."
                )

        # A completed run must never be processed again.
        if processing_run.status == "completed":
            print(
                f"Skipping document {document_id}: "
                f"run {processing_run_id} is already completed."
            )

            return {
                "document_id": document_id,
                "status": "completed",
                "processing_run_id": processing_run_id,
                "attempt_number": processing_run.attempt_number,
                "chunks_created": processing_run.chunks_created or 0,
                "skipped": True,
            }

        # Celery retries reuse the same processing run.
        processing_run.attempt_number = self.request.retries + 1
        processing_run.status = "processing"
        processing_run.completed_at = None
        processing_run.error_message = None

        # Reset document status at the beginning of every attempt.
        doc.status = "processing"

        db.commit()

        print(
            f"Processing document {document_id}; "
            f"run {processing_run_id}; "
            f"attempt {self.request.retries + 1}."
        )

        # 2. Validate file and document type
        if not os.path.isfile(file_path):
            raise FileNotFoundError(
                f"PDF file not found: {file_path}"
            )

        document_type = (
            doc.document_type or ""
        ).strip().lower()

        if document_type not in {"original", "amendment"}:
            raise ValueError(
                f"Document {doc.id} has invalid document_type: "
                f"{document_type!r}. Expected 'original' or 'amendment'."
            )

        # 3. Extract PDF text and apply OCR
        doc.status = "extracting_text"
        db.commit()

        text_pages = []

        with pdfplumber.open(file_path) as pdf:
            for i, page in enumerate(pdf.pages):
                extracted = page.extract_text() or ""

                if page_needs_ocr(extracted):
                    print(
                        f"Page {i + 1}: insufficient PDF text; "
                        "running OCR."
                    )

                    image = render_page_to_image(file_path, i)
                    extracted = ocr_page_with_tesseract(image)

                else:
                    print(
                        f"Page {i + 1}: sufficient PDF text; "
                        "skipping OCR."
                    )

                text_pages.append(extracted or "")

        full_text = "\n".join(text_pages)

        if not full_text.strip():
            raise ValueError(
                f"No readable text extracted from document "
                f"{document_id}."
            )

        # 4. Extract structured lease fields
        doc.status = "extracting_fields"
        db.commit()

        lease_abstract = extract_lease_abstract(
            lease_text=full_text,
            document_type=document_type,
        )

        extracted_fields = lease_abstract.model_dump()

        print("=" * 60)
        print(f"LEASE DOCUMENT: {document_id}")
        print(f"LEASE ID: {lease_id}")
        print(f"DOCUMENT TYPE: {document_type}")
        print(f"EXTRACTED FIELD COUNT: {len(extracted_fields)}")
        print("=" * 60)

        # 5. Generate chunks and embeddings
        chunks = chunk_text(full_text)
        chunks_created = len(chunks)

        print(f"Created {chunks_created} document chunks.")

        vectors = embed_texts(chunks) if chunks else []

        if len(vectors) != len(chunks):
            raise ValueError(
                "Embedding count does not match chunk count."
            )

        # 6. Save extraction and replace chunks
        doc.extracted_fields = extracted_fields
        doc.raw_text = full_text
        doc.status = "resolving"

        db.query(DocumentChunk).filter(
            DocumentChunk.document_id == document_id
        ).delete(synchronize_session=False)

        for index, (chunk, vector) in enumerate(
            zip(chunks, vectors)
        ):
            db.add(
                DocumentChunk(
                    document_id=document_id,
                    lease_id=lease_id,
                    chunk_text=chunk,
                    chunk_index=index,
                    embedding=vector,
                )
            )

        # 7. Activate original baseline
        if document_type == "original":
            lease = (
                db.query(Lease)
                .filter(Lease.id == lease_id)
                .with_for_update()
                .first()
            )

            if lease and doc.baseline_version is not None:
                current_version = lease.active_baseline_version

                if (
                    current_version is None
                    or doc.baseline_version >= current_version
                ):
                    lease.active_baseline_version = (
                        doc.baseline_version
                    )

                    print(
                        f"Activated baseline version "
                        f"{doc.baseline_version} for lease {lease.id}."
                    )

                else:
                    print(
                        f"Keeping active baseline version "
                        f"{current_version}. Document {doc.id} belongs "
                        f"to older version {doc.baseline_version}."
                    )

        # 8. Complete document and processing run
        doc.status = "completed"

        processing_run.status = "completed"
        processing_run.completed_at = utc_now()
        processing_run.error_message = None
        processing_run.chunks_created = chunks_created

        completed_attempt_number = processing_run.attempt_number

        db.commit()

        print(
            f"Document {document_id} processed successfully. "
            f"Run: {processing_run_id}; "
            f"attempt: {completed_attempt_number}."
        )

        # 9. Close DB session
        db.close()
        db = None

        # 10. Recompute resolved lease fields
        try:
            recompute_resolved(lease_id)

            print(
                f"Resolved lease fields recomputed for "
                f"lease {lease_id}."
            )

        except Exception as exc:
            # Document processing is already complete.
            # Resolution recovery is a separate concern.
            print(
                f"Resolution recomputation failed for lease {lease_id}: "
                f"{type(exc).__name__}: {exc}"
            )

        return {
            "document_id": document_id,
            "status": "completed",
            "processing_run_id": processing_run_id,
            "attempt_number": completed_attempt_number,
            "chunks_created": chunks_created,
        }

    except Exception as exc:
        print(
            f"Error processing document {document_id}: "
            f"{type(exc).__name__}: {exc}"
        )

        if db is not None:
            try:
                db.rollback()
            except Exception:
                pass

        # 11. Retry using the same processing run
        if self.request.retries < self.max_retries:
            retry_db = None

            try:
                if processing_run_id is not None:
                    retry_db = SessionLocal()

                    processing_run = (
                        retry_db.query(DocumentProcessingRun)
                        .filter(
                            DocumentProcessingRun.id
                            == processing_run_id
                        )
                        .first()
                    )

                    if processing_run is not None:
                        processing_run.status = "processing"
                        processing_run.error_message = (
                            f"{type(exc).__name__}: {exc}"
                        )
                        processing_run.completed_at = None

                        retry_db.commit()

            except Exception as history_exc:
                if retry_db is not None:
                    retry_db.rollback()

                print(
                    "Could not update processing history before retry: "
                    f"{type(history_exc).__name__}: {history_exc}"
                )

            finally:
                if retry_db is not None:
                    retry_db.close()

            raise self.retry(
                exc=exc,
                countdown=10,
                args=(
                    document_id,
                    file_path,
                    processing_run_id,
                ),
                kwargs={},
            )

        # 12. All retries exhausted
        failure_db = None

        try:
            failure_db = SessionLocal()

            failed_doc = (
                failure_db.query(LeaseDocument)
                .filter(LeaseDocument.id == document_id)
                .first()
            )

            if failed_doc is not None:
                failed_doc.status = "failed"

            if processing_run_id is not None:
                failed_run = (
                    failure_db.query(DocumentProcessingRun)
                    .filter(
                        DocumentProcessingRun.id
                        == processing_run_id
                    )
                    .first()
                )

                if failed_run is not None:
                    failed_run.status = "failed"
                    failed_run.completed_at = utc_now()
                    failed_run.error_message = (
                        f"{type(exc).__name__}: {exc}"
                    )

            failure_db.commit()

        except Exception as status_exc:
            if failure_db is not None:
                failure_db.rollback()

            print(
                "Could not save terminal failure status: "
                f"{type(status_exc).__name__}: {status_exc}"
            )

        finally:
            if failure_db is not None:
                failure_db.close()

        raise

    finally:
        if db is not None:
            db.close()