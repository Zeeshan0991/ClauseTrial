
import json
import logging

from fastapi import HTTPException

from database import (
    SessionLocal,
    Lease,
    LeaseDocument,
    FieldOverride,
    FieldResolutionHistory,
)
from resolution import resolve_lease_fields
from retrieval import fill_missing_fields_via_retrieval


logger = logging.getLogger(__name__)


# ============================================================
# HELPERS
# ============================================================

def _same_value(first, second) -> bool:
    """
    Compare values without treating True as 1 or False as 0.
    """

    return type(first) is type(second) and first == second


def _json_copy(value):
    """
    Return a JSON-safe copy of a database JSON value.
    """

    if value is None:
        return None

    return json.loads(
        json.dumps(value, default=str)
    )


# ============================================================
# PORTFOLIO SNAPSHOT
# ============================================================

def portfolio_snapshot() -> list[dict]:
    """
    Load portfolio data for lease lists, dashboard statistics,
    and the global review queue.

    Historical documents remain included in document counts,
    but documents belonging to replaced baselines do not
    determine the current lease processing status.
    """

    db = SessionLocal()

    try:
        leases = (
            db.query(
                Lease.id,
                Lease.property_name,
                Lease.resolved_cache,
                Lease.active_baseline_version,
            )
            .order_by(Lease.id.desc())
            .all()
        )

        docs = db.query(
            LeaseDocument.lease_id,
            LeaseDocument.status,
            LeaseDocument.effective_date,
            LeaseDocument.baseline_version,
        ).all()

        overrides = db.query(
            FieldOverride.lease_id,
            FieldOverride.field_name,
        ).all()

    finally:
        db.close()

    docs_by_lease: dict[int, list] = {}

    for lease_id, status, effective_date, baseline_version in docs:
        docs_by_lease.setdefault(
            lease_id,
            [],
        ).append({
            "status": status,
            "effective_date": effective_date,
            "baseline_version": baseline_version,
        })

    overridden: dict[int, set] = {}

    for lease_id, field_name in overrides:
        overridden.setdefault(
            lease_id,
            set(),
        ).add(field_name)

    snapshot = []

    for (
        lease_id,
        property_name,
        cache,
        active_baseline_version,
    ) in leases:

        lease_docs = docs_by_lease.get(lease_id, [])

        # Keep historical documents in the counts, but exclude
        # replaced baseline documents from current status.
        if active_baseline_version is None:
            current_docs = lease_docs

        else:
            current_docs = [
                document
                for document in lease_docs
                if (
                    document["baseline_version"]
                    == active_baseline_version
                    or (
                        document["baseline_version"] is not None
                        and document["baseline_version"]
                        > active_baseline_version
                    )
                )
            ]

        all_statuses = [
            document["status"]
            for document in lease_docs
        ]

        current_statuses = [
            document["status"]
            for document in current_docs
        ]

        skip = overridden.get(lease_id, set())

        flagged = {}
        conflicts = 0

        for field_name, info in (cache or {}).items():
            if field_name in skip:
                continue

            if not isinstance(info, dict):
                continue

            if info.get("needs_review"):
                flagged[field_name] = info

            if info.get("conflict_with"):
                conflicts += 1

        if "failed" in current_statuses:
            status = "failed"

        elif any(
            doc_status != "completed"
            for doc_status in current_statuses
        ):
            status = "processing"

        else:
            status = (
                "review"
                if flagged
                else "resolved"
            )

        snapshot.append({
            "id": lease_id,
            "property_name": property_name,
            "document_count": len(lease_docs),
            "completed_docs": all_statuses.count("completed"),
            "last_updated": max(
                (
                    document["effective_date"]
                    for document in lease_docs
                    if document["effective_date"]
                ),
                default=None,
            ),
            "status": status,
            "flagged": flagged,
            "conflict_count": conflicts,
        })

    return snapshot


# ============================================================
# FIELD NORMALIZATION
# ============================================================

def _normalize(info: dict) -> dict:
    """
    Normalize resolved fields, including retrieval results.
    """

    return {
        "value": info.get("value"),
        "source_document": info.get("source_document"),
        "source_document_id": info.get("source_document_id"),
        "source_date": (
            str(info["source_date"])
            if info.get("source_date")
            else None
        ),
        "confidence": info.get("confidence"),
        "needs_review": info.get("needs_review", False),
        "conflict_with": info.get("conflict_with"),
        "ai_justification": info.get("ai_justification"),
        "candidates": info.get("candidates"),
        "evidence_excerpt": info.get("evidence_excerpt"),
    }


# ============================================================
# JSON SERIALIZATION
# ============================================================

def _serialize_resolved(resolved: dict) -> dict:
    """
    Normalize fields and ensure JSON serializability.
    """

    normalized = {
        field_name: _normalize(info)
        for field_name, info in resolved.items()
    }

    return _json_copy(normalized)


# ============================================================
# EVIDENCE EXCERPT
# ============================================================

def _find_evidence_excerpt(
    raw_text: str | None,
    value,
    context_chars: int = 350,
) -> str | None:
    """
    Find the resolved value in the source document text
    and return a passage around its first occurrence.

    Returns None when the value cannot be located.
    """

    if not raw_text or value is None:
        return None

    search_value = str(value).strip()

    if not search_value or search_value.lower() in {
        "none",
        "null",
        "unknown",
        "not found",
    }:
        return None

    text_lower = raw_text.lower()
    value_lower = search_value.lower()

    position = text_lower.find(value_lower)

    if position == -1:
        return None

    start = max(0, position - context_chars)

    end = min(
        len(raw_text),
        position + len(search_value) + context_chars,
    )

    excerpt = raw_text[start:end].strip()

    if start > 0:
        excerpt = "..." + excerpt

    if end < len(raw_text):
        excerpt += "..."

    return excerpt


# ============================================================
# RECOMPUTE RESOLVED LEASE
# ============================================================

def recompute_resolved(lease_id: int) -> dict:
    """
    Recompute lease fields using completed documents.

    Resolution:
    - One original: establishes the baseline.
    - Amendments: overlay changes on the original.
    - No original: amendment values remain tentative.
    - Multiple originals: baseline is ambiguous.

    Retrieval is only allowed when exactly one completed
    original exists.

    FieldResolutionHistory records actual changes between
    the latest persisted cache and the new resolution.
    """

    db = SessionLocal()

    try:
        lease = (
            db.query(Lease)
            .filter(Lease.id == lease_id)
            .first()
        )

        if lease is None:
            return None

        active_baseline_version = lease.active_baseline_version

        documents = (
            db.query(LeaseDocument)
            .filter(
                LeaseDocument.lease_id == lease_id,
                LeaseDocument.status == "completed",
                LeaseDocument.extracted_fields.isnot(None),
            )
            .order_by(LeaseDocument.effective_date.asc())
            .all()
        )

        # Only documents belonging to the active baseline can
        # influence the current resolution.
        #
        # If there is no active baseline, retain all completed
        # documents so ambiguous-original logic can run.
        if active_baseline_version is not None:
            documents = [
                document
                for document in documents
                if (
                    document.baseline_version
                    == active_baseline_version
                )
            ]

        # Build dictionaries while the database session is open.
        doc_dicts = [
            {
                "id": document.id,
                "filename": document.filename,
                "effective_date": document.effective_date,
                "document_type": document.document_type,
                "extracted_fields": document.extracted_fields,
                "raw_text": document.raw_text,
            }
            for document in documents
        ]

    finally:
        db.close()

    # --------------------------------------------------------
    # RULE-BASED RESOLUTION
    # --------------------------------------------------------

    resolved = resolve_lease_fields([
        {
            key: value
            for key, value in document.items()
            if key != "raw_text"
        }
        for document in doc_dicts
    ])

    original_count = sum(
        1
        for document in doc_dicts
        if document["document_type"] == "original"
    )

    # --------------------------------------------------------
    # SEMANTIC RETRIEVAL
    # --------------------------------------------------------

    # Retrieval must not make an absent or ambiguous original
    # appear to be an established baseline.
    if doc_dicts and original_count == 1:
        try:
            resolved = fill_missing_fields_via_retrieval(
                lease_id,
                resolved,
            )

        except Exception:
            logger.exception(
                "Retrieval failed for lease %s. "
                "Continuing with rule-based resolution.",
                lease_id,
            )

    elif original_count == 0:
        logger.warning(
            "Lease %s has no completed original document. "
            "Retrieval skipped.",
            lease_id,
        )

    elif original_count > 1:
        logger.warning(
            "Lease %s has multiple completed original documents. "
            "Baseline is ambiguous. Retrieval skipped.",
            lease_id,
        )

    normalized = _serialize_resolved(resolved)

    # Avoid caching an empty skeleton when no completed extracted
    # documents exist.
    if not doc_dicts:
        return normalized

    # --------------------------------------------------------
    # PERSIST CACHE AND AUDIT HISTORY
    # --------------------------------------------------------

    cache_db = SessionLocal()

    try:
        # Lock the lease row while persisting the cache and audit
        # history so simultaneous cache writers do not write at
        # exactly the same time.
        lease = (
            cache_db.query(Lease)
            .filter(Lease.id == lease_id)
            .with_for_update()
            .first()
        )

        if lease is None:
            raise HTTPException(
                status_code=404,
                detail=f"Lease {lease_id} not found.",
            )

        # Build document metadata for identifying field sources.
        document_metadata = {
            document["id"]: document
            for document in doc_dicts
        }

        # Read the latest persisted cache immediately before
        # comparing values and creating audit records.
        latest_cache = lease.resolved_cache
        previous_fields = _json_copy(latest_cache) or {}

        # ----------------------------------------------------
        # FIELD RESOLUTION AUDIT
        # ----------------------------------------------------

        for field_name in set(previous_fields) | set(normalized):
            old_info = previous_fields.get(field_name)
            new_info = normalized.get(field_name)

            old_value = (
                old_info.get("value")
                if isinstance(old_info, dict)
                else None
            )

            new_value = (
                new_info.get("value")
                if isinstance(new_info, dict)
                else None
            )

            # Avoid recording empty fields on first resolution.
            if old_info is None and new_value is None:
                continue

            # Compare types as well as values.
            if _same_value(old_value, new_value):
                continue

            source_document_id = (
                new_info.get("source_document_id")
                if isinstance(new_info, dict)
                else None
            )

            source_document = document_metadata.get(
                source_document_id
            )

            document_type = (
                source_document.get("document_type")
                if source_document
                else None
            )

            change_type = (
                document_type
                if document_type in {"original", "amendment"}
                else "resolution"
            )

            effective_date = (
                source_document.get("effective_date")
                if source_document
                else None
            )

            reason = (
                new_info.get("ai_justification")
                if isinstance(new_info, dict)
                else None
            )

            # ------------------------------------------------
            # SUPPORTING EVIDENCE
            # ------------------------------------------------

            # Prefer evidence returned by resolution.py or
            # retrieval.py.
            evidence_excerpt = (
                new_info.get("evidence_excerpt")
                if isinstance(new_info, dict)
                else None
            )

            # If no evidence was supplied, try locating the
            # resolved value in the source document text.
            if not evidence_excerpt:
                raw_text = (
                    source_document.get("raw_text")
                    if source_document
                    else None
                )

                evidence_excerpt = _find_evidence_excerpt(
                    raw_text=raw_text,
                    value=new_value,
                )

            cache_db.add(
                FieldResolutionHistory(
                    lease_id=lease_id,
                    field_name=field_name,
                    previous_value=old_value,
                    new_value=new_value,
                    source_document_id=source_document_id,
                    change_type=change_type,
                    effective_date=effective_date,
                    reason=reason,
                    evidence_excerpt=evidence_excerpt,
                )
            )

        # Save the new cache and audit records together.
        lease.resolved_cache = normalized

        cache_db.commit()

    except Exception:
        cache_db.rollback()
        raise

    finally:
        cache_db.close()

    return normalized


# ============================================================
# GET RESOLVED LEASE
# ============================================================

def get_resolved(lease_id: int) -> dict:
    """
    Return cached resolved fields with human overrides applied.

    Human-reviewed values always take precedence.
    """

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
                detail=f"Lease {lease_id} not found.",
            )

        cached = lease.resolved_cache

        overrides = (
            db.query(FieldOverride)
            .filter(FieldOverride.lease_id == lease_id)
            .all()
        )

        override_map = {
            override.field_name: override.value
            for override in overrides
        }

        cached_copy = _json_copy(cached)

    finally:
        db.close()

    if cached_copy is None:
        cached_copy = recompute_resolved(lease_id)

    resolved = {
        field_name: dict(info)
        for field_name, info in (cached_copy or {}).items()
    }

    # Human-confirmed values take precedence.
    for field_name, value in override_map.items():
        if field_name in resolved:
            resolved[field_name] = {
                "value": value,
                "source_document": "Human review",
                "source_document_id": None,
                "source_date": None,
                "confidence": 1.0,
                "needs_review": False,
                "conflict_with": None,
                "ai_justification": None,
                "candidates": None,
                "evidence_excerpt": None,
            }

    return resolved
