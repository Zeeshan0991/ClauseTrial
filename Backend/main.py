
import glob
import os
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import (
    FastAPI,
    File,
    Form,
    HTTPException,
    Request,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from deletion import router as deletion_router
from fastapi.responses import StreamingResponse
from sqlalchemy import func

from database import (
    FieldOverride,
    FieldResolutionHistory,
    Lease,
    LeaseDocument,
    SessionLocal,
    DocumentChunk,
    DocumentProcessingRun,
)
from resolution import FIELD_GROUPS
from resolved_service import (
    get_resolved,
    portfolio_snapshot,
)
from export import build_lease_excel
from tasks import process_lease_document


app = FastAPI()


def utc_now():
    """Return a timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


# ---------------------------------------
# HTTP Request Timing Middleware
# ---------------------------------------

@app.middleware("http")
async def log_timing(request: Request, call_next):
    start = time.perf_counter()

    try:
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start) * 1000

        print(
            f"{request.method} {request.url.path} "
            f"-> {response.status_code} in {elapsed_ms:.0f} ms"
        )

        return response

    except Exception:
        elapsed_ms = (time.perf_counter() - start) * 1000

        print(
            f"{request.method} {request.url.path} "
            f"-> ERROR in {elapsed_ms:.0f} ms"
        )
        raise


# ---------------------------------------
# CORS
# ---------------------------------------

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(deletion_router)


# ---------------------------------------
# Upload Directory
# ---------------------------------------

BACKEND_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = str(BACKEND_DIR / "uploaded_files")

os.makedirs(UPLOAD_DIR, exist_ok=True)


# ---------------------------------------
# Root
# ---------------------------------------

@app.get("/")
def read_root():
    return {"message": "Backend is alive"}


# ---------------------------------------
# Create Lease
# ---------------------------------------

@app.post("/leases")
def create_lease(
    property_name: str = Form(...),
    tenant_name: str = Form(None),
):
    db = SessionLocal()

    try:
        lease = Lease(
            property_name=property_name,
            tenant_name=tenant_name,
        )

        db.add(lease)
        db.commit()
        db.refresh(lease)

        return {
            "id": lease.id,
            "property_name": lease.property_name,
            "tenant_name": lease.tenant_name,
        }

    finally:
        db.close()


# ---------------------------------------
# Baseline Versioning
# ---------------------------------------

def get_next_baseline_version(lease: Lease) -> int:
    return (lease.active_baseline_version or 0) + 1


# ---------------------------------------
# Processing Run Helpers
# ---------------------------------------

def create_processing_run(db, document_id: int):
    """
    Create a new logical processing run.

    Celery retries will reuse this record.
    Manual reprocessing creates a separate record.
    """
    run = DocumentProcessingRun(
        document_id=document_id,
        status="processing",
        attempt_number=1,
        started_at=utc_now(),
        completed_at=None,
        error_message=None,
        chunks_created=None,
    )

    db.add(run)
    db.flush()

    return run


def mark_enqueue_failure(
    document_id: int,
    processing_run_id: int,
    exc: Exception,
):
    """
    Mark the document and its processing run as failed
    when Celery cannot accept the task.
    """
    db = SessionLocal()

    try:
        doc = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.id == document_id)
            .first()
        )

        run = (
            db.query(DocumentProcessingRun)
            .filter(
                DocumentProcessingRun.id == processing_run_id
            )
            .first()
        )

        error_message = (
            f"Task enqueue failed: {type(exc).__name__}: {exc}"
        )

        if doc:
            doc.status = "failed"

        if run:
            run.status = "failed"
            run.completed_at = utc_now()
            run.error_message = error_message

        db.commit()

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


# ---------------------------------------
# Upload Lease Document
# ---------------------------------------

@app.post("/leases/{lease_id}/documents")
async def upload_document(
    lease_id: int,
    document_type: str = Form(...),
    effective_date: str = Form(...),
    file: UploadFile = File(...),
    replace_original: bool = Form(False),
):
    db = SessionLocal()

    file_path = None
    doc_id = None
    processing_run_id = None
    baseline_version = None

    try:
        # Lock the lease to coordinate concurrent uploads.
        lease = (
            db.query(Lease)
            .filter(Lease.id == lease_id)
            .with_for_update()
            .first()
        )

        if lease is None:
            raise HTTPException(
                status_code=404,
                detail="Lease not found",
            )

        if document_type not in {"original", "amendment"}:
            raise HTTPException(
                status_code=400,
                detail="Invalid document type",
            )

        try:
            parsed_date = datetime.strptime(
                effective_date,
                "%Y-%m-%d",
            ).date()

        except ValueError:
            raise HTTPException(
                status_code=400,
                detail="Invalid effective date. Use YYYY-MM-DD.",
            )

        if not file.filename:
            raise HTTPException(
                status_code=400,
                detail="A filename is required",
            )

        existing_originals = (
            db.query(LeaseDocument)
            .filter(
                LeaseDocument.lease_id == lease_id,
                LeaseDocument.document_type == "original",
            )
            .order_by(LeaseDocument.id.asc())
            .all()
        )

        # ---------------------------------------
        # Amendment validation
        # ---------------------------------------

        if document_type == "amendment":

            # An amendment must belong to an active original.
            if lease.active_baseline_version is None:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "An original lease must be successfully "
                        "processed before uploading an amendment."
                    ),
                )

            # Do not attach amendments to the previous baseline
            # while a replacement original is processing.
            pending_original = (
                db.query(LeaseDocument)
                .filter(
                    LeaseDocument.lease_id == lease_id,
                    LeaseDocument.document_type == "original",
                    LeaseDocument.status.in_([
                        "processing",
                        "extracting_text",
                        "extracting_fields",
                        "resolving",
                    ]),
                    LeaseDocument.baseline_version.isnot(None),
                    LeaseDocument.baseline_version
                    != lease.active_baseline_version,
                )
                .first()
            )

            if pending_original:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "A replacement original is still processing. "
                        "Upload amendments after it has completed."
                    ),
                )

        # ---------------------------------------
        # Original baseline assignment
        # ---------------------------------------

        if document_type == "original":

            if existing_originals:

                if not replace_original:
                    raise HTTPException(
                        status_code=409,
                        detail={
                            "confirmation_required": True,
                            "message": (
                                "An original lease document already "
                                "exists. Confirm if this upload is "
                                "a replacement or restated original."
                            ),
                            "existing_originals": [
                                {
                                    "id": doc.id,
                                    "filename": doc.filename,
                                    "status": doc.status,
                                    "effective_date": (
                                        doc.effective_date.isoformat()
                                        if doc.effective_date
                                        else None
                                    ),
                                }
                                for doc in existing_originals
                            ],
                        },
                    )

                highest_version = (
                    db.query(
                        func.max(LeaseDocument.baseline_version)
                    )
                    .filter(
                        LeaseDocument.lease_id == lease_id
                    )
                    .scalar()
                    or 0
                )

                baseline_version = max(
                    lease.active_baseline_version or 0,
                    highest_version,
                ) + 1

            else:
                baseline_version = 1

        else:
            baseline_version = lease.active_baseline_version

        # ---------------------------------------
        # Save uploaded PDF
        # ---------------------------------------

        safe_filename = os.path.basename(file.filename)

        stored_filename = (
            f"{lease_id}_{uuid.uuid4().hex}_{safe_filename}"
        )

        file_path = os.path.join(
            UPLOAD_DIR,
            stored_filename,
        )

        with open(file_path, "wb") as output_file:
            while True:
                content = await file.read(1024 * 1024)

                if not content:
                    break

                output_file.write(content)

        # ---------------------------------------
        # Create document and processing run
        # ---------------------------------------

        doc = LeaseDocument(
            lease_id=lease_id,
            document_type=document_type,
            effective_date=parsed_date,
            filename=safe_filename,
            status="processing",
            baseline_version=baseline_version,
        )

        db.add(doc)
        db.flush()

        processing_run = create_processing_run(
            db,
            doc.id,
        )

        doc_id = doc.id
        processing_run_id = processing_run.id

        # Do not activate a replacement baseline here.
        # The Celery task activates it after successful processing.
        db.commit()

    except HTTPException:
        db.rollback()

        if file_path and os.path.exists(file_path):
            os.remove(file_path)

        raise

    except Exception:
        db.rollback()

        if file_path and os.path.exists(file_path):
            os.remove(file_path)

        raise

    finally:
        db.close()
        await file.close()

    # ---------------------------------------
    # Queue Celery task
    # ---------------------------------------

    try:
        process_lease_document.delay(
            doc_id,
            file_path,
            processing_run_id,
        )

    except Exception as exc:
        mark_enqueue_failure(
            doc_id,
            processing_run_id,
            exc,
        )

        raise HTTPException(
            status_code=503,
            detail=(
                "Document was saved, but background processing "
                "could not be started."
            ),
        ) from exc

    return {
        "message": "Upload received, processing in background",
        "document_id": doc_id,
        "baseline_version": baseline_version,
        "processing_run_id": processing_run_id,
    }


# ---------------------------------------
# Find Stored Document
# ---------------------------------------

def find_stored_document_path(
    doc_id: int,
    lease_id: int,
    filename: str,
):
    """
    Locate an uploaded PDF in the directory anchored to main.py.
    """
    safe_name = os.path.basename(filename or "")

    if not safe_name:
        return None

    patterns = [
        os.path.join(
            UPLOAD_DIR,
            f"{lease_id}_*_{safe_name}",
        ),
        os.path.join(
            UPLOAD_DIR,
            f"{doc_id}_{safe_name}",
        ),
        os.path.join(
            UPLOAD_DIR,
            f"{lease_id}_{safe_name}",
        ),
    ]

    for pattern in patterns:
        matches = glob.glob(pattern)

        if matches:
            return matches[0]

    return None


# ---------------------------------------
# Reprocess Existing Lease Document
# ---------------------------------------

@app.post("/documents/{document_id}/reprocess")
def reprocess_document(document_id: int):
    db = SessionLocal()

    processing_run_id = None
    file_path = None

    try:
        # Lock the document to prevent concurrent reprocessing
        # requests from creating competing runs.
        doc = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.id == document_id)
            .with_for_update()
            .first()
        )

        if doc is None:
            raise HTTPException(
                status_code=404,
                detail="Document not found",
            )

        if doc.status not in ("completed", "failed"):
            raise HTTPException(
                status_code=409,
                detail=f"Document is currently {doc.status}",
            )

        file_path = find_stored_document_path(
            doc_id=doc.id,
            lease_id=doc.lease_id,
            filename=doc.filename,
        )

        if not file_path or not os.path.isfile(file_path):
            raise HTTPException(
                status_code=409,
                detail=(
                    "Original PDF could not be found. "
                    "The file may have been moved or deleted."
                ),
            )

        # Each manual reprocessing request creates a new run.
        processing_run = create_processing_run(
            db,
            doc.id,
        )

        processing_run_id = processing_run.id

        doc.status = "processing"

        db.commit()

    except HTTPException:
        db.rollback()
        raise

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()

    try:
        process_lease_document.delay(
            document_id,
            file_path,
            processing_run_id,
        )

    except Exception as exc:
        mark_enqueue_failure(
            document_id,
            processing_run_id,
            exc,
        )

        raise HTTPException(
            status_code=503,
            detail=(
                "Could not enqueue document for reprocessing."
            ),
        ) from exc

    return {
        "document_id": document_id,
        "status": "processing",
        "processing_run_id": processing_run_id,
        "message": "Document queued for reprocessing",
    }


# ---------------------------------------
# Resolved Lease
# ---------------------------------------

@app.get("/leases/{lease_id}/resolved")
def get_resolved_lease(lease_id: int):
    return get_resolved(lease_id)


# ---------------------------------------
# Review Queue for One Lease
# ---------------------------------------

@app.get("/leases/{lease_id}/review-queue")
def get_review_queue(lease_id: int):
    resolved = get_resolved_lease(lease_id)

    return {
        field_name: info
        for field_name, info in resolved.items()
        if info.get("needs_review", False)
    }


# ---------------------------------------
# Human Field Override
# ---------------------------------------

@app.post("/leases/{lease_id}/override")
def override_field(
    lease_id: int,
    field_name: str = Form(...),
    value: str = Form(...),
    reviewer_note: str = Form(None),
):
    valid_fields = {
        name
        for fields in FIELD_GROUPS.values()
        for name in fields
    }

    if field_name not in valid_fields:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown lease field: {field_name}",
        )

    value = value.strip()

    if not value:
        raise HTTPException(
            status_code=400,
            detail="Override value cannot be empty.",
        )

    current_resolved = get_resolved(lease_id)

    previous_info = current_resolved.get(field_name, {})
    previous_value = previous_info.get("value")

    db = SessionLocal()

    try:
        lease = (
            db.query(Lease)
            .filter(Lease.id == lease_id)
            .first()
        )

        if lease is None:
            raise HTTPException(
                status_code=404,
                detail="Lease not found",
            )

        (
            db.query(FieldOverride)
            .filter(
                FieldOverride.lease_id == lease_id,
                FieldOverride.field_name == field_name,
            )
            .delete(synchronize_session=False)
        )

        override = FieldOverride(
            lease_id=lease_id,
            field_name=field_name,
            value=value,
            reviewer_note=reviewer_note,
        )

        db.add(override)

        # Record history only when the value actually changes.
        if (
            type(previous_value) is not type(value)
            or previous_value != value
        ):
            history = FieldResolutionHistory(
                lease_id=lease_id,
                field_name=field_name,
                previous_value=previous_value,
                new_value=value,
                source_document_id=None,
                change_type="override",
                effective_date=None,
                reason=reviewer_note,
            )

            db.add(history)

        db.commit()

        return {
            "message": "Override saved",
            "field_name": field_name,
            "previous_value": previous_value,
            "value": value,
        }

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


# ---------------------------------------
# Lease Resolution History
# ---------------------------------------

@app.get("/leases/{lease_id}/history")
def get_lease_history(lease_id: int):
    db = SessionLocal()

    try:
        lease = (
            db.query(Lease)
            .filter(Lease.id == lease_id)
            .first()
        )

        if lease is None:
            raise HTTPException(
                status_code=404,
                detail="Lease not found",
            )

        history_records = (
            db.query(
                FieldResolutionHistory,
                LeaseDocument.filename,
            )
            .outerjoin(
                LeaseDocument,
                FieldResolutionHistory.source_document_id
                == LeaseDocument.id,
            )
            .filter(
                FieldResolutionHistory.lease_id == lease_id
            )
            .order_by(
                FieldResolutionHistory.created_at.desc(),
                FieldResolutionHistory.id.desc(),
            )
            .all()
        )

        return [
            {
                "id": record.id,
                "field_name": record.field_name,
                "previous_value": record.previous_value,
                "new_value": record.new_value,
                "change_type": record.change_type,
                "source_document_id": record.source_document_id,
                "source_document": filename,
                "effective_date": (
                    record.effective_date.isoformat()
                    if record.effective_date
                    else None
                ),
                "reason": record.reason,
                "evidence_excerpt": record.evidence_excerpt,
                "created_at": (
                    record.created_at.isoformat()
                    if record.created_at
                    else None
                ),
            }
            for record, filename in history_records
        ]

    finally:
        db.close()


# ---------------------------------------
# Document Detail
# ---------------------------------------

@app.get("/documents/{document_id}")
def get_document_detail(document_id: int):
    db = SessionLocal()

    try:
        doc = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.id == document_id)
            .first()
        )

        if doc is None:
            raise HTTPException(
                status_code=404,
                detail="Document not found",
            )

        lease = (
            db.query(Lease)
            .filter(Lease.id == doc.lease_id)
            .first()
        )

        return {
            "id": doc.id,
            "lease_id": doc.lease_id,
            "property_name": (
                lease.property_name if lease else None
            ),
            "filename": doc.filename,
            "document_type": doc.document_type,
            "effective_date": (
                str(doc.effective_date)
                if doc.effective_date
                else None
            ),
            "status": doc.status,
            "extracted_fields": doc.extracted_fields,
            "raw_text": doc.raw_text,
        }

    finally:
        db.close()


# ---------------------------------------
# Get Document Text
# ---------------------------------------

@app.get("/documents/{document_id}/text")
def get_document_text(document_id: int):
    db = SessionLocal()

    try:
        doc = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.id == document_id)
            .first()
        )

        if doc is None:
            raise HTTPException(
                status_code=404,
                detail="Document not found",
            )

        return {
            "document_id": doc.id,
            "filename": doc.filename,
            "raw_text": doc.raw_text,
        }

    finally:
        db.close()


# ---------------------------------------
# Debug Saved Extraction
# TEMPORARY DIAGNOSTIC ENDPOINT
# ---------------------------------------

@app.get("/documents/{document_id}/debug")
def debug_document_fields(document_id: int):
    db = SessionLocal()

    try:
        doc = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.id == document_id)
            .first()
        )

        if doc is None:
            raise HTTPException(
                status_code=404,
                detail="Document not found",
            )

        fields = doc.extracted_fields

        return {
            "document_id": doc.id,
            "lease_id": doc.lease_id,
            "filename": doc.filename,
            "status": doc.status,
            "extracted_fields_type": type(fields).__name__,
            "extracted_fields": fields,
        }

    finally:
        db.close()


# ---------------------------------------
# Export Lease to Excel
# ---------------------------------------

@app.get("/leases/{lease_id}/export")
def export_lease(lease_id: int):
    db = SessionLocal()

    try:
        lease = (
            db.query(Lease)
            .filter(Lease.id == lease_id)
            .first()
        )

        if lease is None:
            raise HTTPException(
                status_code=404,
                detail="Lease not found",
            )

        property_name = lease.property_name

    finally:
        db.close()

    resolved = get_resolved_lease(lease_id)

    excel_file = build_lease_excel(
        property_name,
        resolved,
    )

    return StreamingResponse(
        excel_file,
        media_type=(
            "application/vnd.openxmlformats-officedocument."
            "spreadsheetml.sheet"
        ),
        headers={
            "Content-Disposition": (
                f"attachment; filename=lease_{lease_id}_abstract.xlsx"
            )
        },
    )


# ---------------------------------------
# Compare / Diff Two Documents
# ---------------------------------------

@app.get("/leases/{lease_id}/diff")
def diff_documents(
    lease_id: int,
    document_id_a: int,
    document_id_b: int,
):
    db = SessionLocal()

    try:
        doc_a = (
            db.query(LeaseDocument)
            .filter(
                LeaseDocument.id == document_id_a,
                LeaseDocument.lease_id == lease_id,
            )
            .first()
        )

        doc_b = (
            db.query(LeaseDocument)
            .filter(
                LeaseDocument.id == document_id_b,
                LeaseDocument.lease_id == lease_id,
            )
            .first()
        )

        if doc_a is None or doc_b is None:
            raise HTTPException(
                status_code=404,
                detail=(
                    "One or both documents were not found "
                    "for this lease"
                ),
            )

        extracted_a = doc_a.extracted_fields or {}
        extracted_b = doc_b.extracted_fields or {}

        metadata_a = {
            "id": doc_a.id,
            "filename": doc_a.filename,
            "effective_date": (
                str(doc_a.effective_date)
                if doc_a.effective_date
                else None
            ),
        }

        metadata_b = {
            "id": doc_b.id,
            "filename": doc_b.filename,
            "effective_date": (
                str(doc_b.effective_date)
                if doc_b.effective_date
                else None
            ),
        }

    finally:
        db.close()

    diff_results = {}

    for group_name, fields in FIELD_GROUPS.items():
        group_a = extracted_a.get(group_name, {})
        group_b = extracted_b.get(group_name, {})

        for field_name in fields:
            value_a = (
                group_a.get(field_name) or {}
            ).get("value")

            value_b = (
                group_b.get(field_name) or {}
            ).get("value")

            diff_results[field_name] = {
                "value_a": value_a,
                "value_b": value_b,
                "changed": (
                    type(value_a) is not type(value_b)
                    or value_a != value_b
                ),
            }

    return {
        "document_a": metadata_a,
        "document_b": metadata_b,
        "fields": diff_results,
    }


# ---------------------------------------
# Document Processing Status
# ---------------------------------------

@app.get("/documents/{document_id}/status")
def get_document_status(document_id: int):
    db = SessionLocal()

    try:
        doc = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.id == document_id)
            .first()
        )

        if doc is None:
            raise HTTPException(
                status_code=404,
                detail="Document not found",
            )

        return {
            "document_id": doc.id,
            "status": doc.status,
        }

    finally:
        db.close()


# ---------------------------------------
# List All Leases
# ---------------------------------------

@app.get("/leases")
def list_leases():
    return [
        {
            "id": s["id"],
            "property_name": s["property_name"],
            "document_count": s["document_count"],
            "status": s["status"],
            "last_updated": (
                str(s["last_updated"])
                if s["last_updated"]
                else None
            ),
        }
        for s in portfolio_snapshot()
    ]


# ---------------------------------------
# Dashboard Statistics
# ---------------------------------------

@app.get("/stats")
def get_stats():
    snap = portfolio_snapshot()

    return {
        "active_leases": len(snap),
        "documents_processed": sum(
            s["completed_docs"] for s in snap
        ),
        "fields_needing_review": sum(
            len(s["flagged"]) for s in snap
        ),
        "recent_conflicts": sum(
            s["conflict_count"] for s in snap
        ),
    }


# ---------------------------------------
# Lease Detail
# ---------------------------------------

@app.get("/leases/{lease_id}")
def get_lease_detail(lease_id: int):
    db = SessionLocal()

    try:
        lease = (
            db.query(Lease)
            .filter(Lease.id == lease_id)
            .first()
        )

        if lease is None:
            raise HTTPException(
                status_code=404,
                detail="Lease not found",
            )

        documents = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.lease_id == lease_id)
            .order_by(LeaseDocument.effective_date)
            .all()
        )

        return {
            "id": lease.id,
            "property_name": lease.property_name,
            "tenant_name": lease.tenant_name,
            "documents": [
                {
                    "id": doc.id,
                    "filename": doc.filename,
                    "document_type": doc.document_type,
                    "effective_date": (
                        str(doc.effective_date)
                        if doc.effective_date
                        else None
                    ),
                    "status": doc.status,
                }
                for doc in documents
            ],
        }

    finally:
        db.close()


# ---------------------------------------
# Global Review Queue
# ---------------------------------------

@app.get("/review-queue")
def get_global_review_queue():
    return [
        {
            "lease_id": s["id"],
            "property_name": s["property_name"],
            "field_name": field_name,
            **info,
        }
        for s in portfolio_snapshot()
        for field_name, info in s["flagged"].items()
    ]


# ---------------------------------------
# List All Documents
# ---------------------------------------

@app.get("/documents")
def list_all_documents():
    db = SessionLocal()

    try:
        docs = (
            db.query(
                LeaseDocument,
                Lease.property_name,
            )
            .join(
                Lease,
                LeaseDocument.lease_id == Lease.id,
            )
            .order_by(
                LeaseDocument.effective_date.desc()
            )
            .all()
        )

        return [
            {
                "id": doc.id,
                "filename": doc.filename,
                "document_type": doc.document_type,
                "effective_date": (
                    str(doc.effective_date)
                    if doc.effective_date
                    else None
                ),
                "status": doc.status,
                "lease_id": doc.lease_id,
                "property_name": property_name,
            }
            for doc, property_name in docs
        ]

    finally:
        db.close()
