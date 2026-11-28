from pathlib import Path

from fastapi import APIRouter, HTTPException
from sqlalchemy.exc import SQLAlchemyError

from database import (
    SessionLocal,
    Lease,
    LeaseDocument,
    DocumentChunk,
    DocumentProcessingRun,
    FieldOverride,
    FieldResolutionHistory,
)

router = APIRouter()

UPLOAD_DIR = Path(__file__).resolve().parent / "uploaded_files"


def remove_uploaded_file(filename):
    """Remove an uploaded file without allowing paths outside UPLOAD_DIR."""
    if not filename:
        return

    try:
        file_path = UPLOAD_DIR / Path(filename).name

        if file_path.parent.resolve() == UPLOAD_DIR.resolve():
            if file_path.is_file():
                file_path.unlink()
    except OSError as exc:
        print(f"Could not remove uploaded file {filename}: {exc}")


@router.delete("/documents/{document_id}")
def delete_document(document_id: int):
    db = SessionLocal()

    try:
        document = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.id == document_id)
            .first()
        )

        if document is None:
            raise HTTPException(status_code=404, detail="Document not found")

        lease_id = document.lease_id
        filename = document.filename

        # Remove records that reference this document.
        db.query(FieldResolutionHistory).filter(
            FieldResolutionHistory.source_document_id == document_id
        ).delete(synchronize_session=False)

        db.query(DocumentProcessingRun).filter(
            DocumentProcessingRun.document_id == document_id
        ).delete(synchronize_session=False)

        db.query(DocumentChunk).filter(
            DocumentChunk.document_id == document_id
        ).delete(synchronize_session=False)

        db.delete(document)

        # Invalidate the cached lease resolution after document removal.
        if lease_id is not None:
            lease = db.query(Lease).filter(Lease.id == lease_id).first()
            if lease:
                lease.resolved_cache = None
                lease.active_baseline_version = None

        db.commit()

        remove_uploaded_file(filename)

        return {
            "success": True,
            "message": "Document deleted successfully",
            "document_id": document_id,
        }

    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Database error while deleting document",
        ) from exc
    finally:
        db.close()


@router.delete("/leases/{lease_id}")
def delete_lease(lease_id: int):
    db = SessionLocal()

    try:
        lease = db.query(Lease).filter(Lease.id == lease_id).first()

        if lease is None:
            raise HTTPException(status_code=404, detail="Lease not found")

        documents = (
            db.query(LeaseDocument)
            .filter(LeaseDocument.lease_id == lease_id)
            .all()
        )

        document_ids = [document.id for document in documents]
        filenames = [document.filename for document in documents]

        # Delete all dependent records before deleting their parent records.
        db.query(FieldResolutionHistory).filter(
            FieldResolutionHistory.lease_id == lease_id
        ).delete(synchronize_session=False)

        db.query(FieldOverride).filter(
            FieldOverride.lease_id == lease_id
        ).delete(synchronize_session=False)

        if document_ids:
            db.query(DocumentProcessingRun).filter(
                DocumentProcessingRun.document_id.in_(document_ids)
            ).delete(synchronize_session=False)

            db.query(DocumentChunk).filter(
                DocumentChunk.document_id.in_(document_ids)
            ).delete(synchronize_session=False)

        db.query(LeaseDocument).filter(
            LeaseDocument.lease_id == lease_id
        ).delete(synchronize_session=False)

        db.delete(lease)
        db.commit()

        for filename in filenames:
            remove_uploaded_file(filename)

        return {
            "success": True,
            "message": "Lease and associated records deleted successfully",
            "lease_id": lease_id,
        }

    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Database error while deleting lease",
        ) from exc
    finally:
        db.close()
