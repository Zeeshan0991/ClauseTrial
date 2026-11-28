
from typing import Optional
import logging
import re

from langfuse import observe
from openai import RateLimitError
from pydantic import BaseModel, Field

from llm_config import client, MODEL
from database import SessionLocal, DocumentChunk, LeaseDocument, Lease
from embeddings import embed_texts
from field_descriptions import FIELD_DESCRIPTIONS


logger = logging.getLogger(__name__)

MAX_CHUNKS = 12
DEFAULT_TOP_K = 2
SINGLE_FIELD_TOP_K = 3


# ============================================================
# PYDANTIC RESPONSE MODELS
# ============================================================

class FieldFinding(BaseModel):
    field_name: str
    found: bool
    value: Optional[str] = None
    evidence: Optional[str] = None
    source_document_id: Optional[int] = None
    reasoning: str = ""


class BatchFindings(BaseModel):
    findings: list[FieldFinding] = Field(default_factory=list)


class RetrievedValue(BaseModel):
    found: bool
    value: Optional[str] = None
    evidence: Optional[str] = None
    reasoning: str = ""


# ============================================================
# FIELD-SPECIFIC EVIDENCE VALIDATION
# ============================================================

def _supports_requested_field(
    field_name: str,
    chunks: list[dict],
) -> bool:
    """
    Apply deterministic checks where related lease concepts
    must not be treated as interchangeable.
    """

    if field_name != "reserved_parking_spaces":
        return True

    reserved_patterns = [
        r"\breserved\s+parking\s+spaces?\b",
        r"\bparking\s+spaces?\s+(?:are\s+)?reserved\b",
        r"\bspaces?\s+reserved\s+for\b",
        r"\bdesignated\s+reserved\s+parking\b",
    ]

    combined_text = "\n".join(
        chunk.get("chunk_text", "")
        for chunk in chunks
    ).lower()

    return any(
        re.search(pattern, combined_text)
        for pattern in reserved_patterns
    )


# ============================================================
# DATABASE SEMANTIC SEARCH
# ============================================================

def search_chunks(
    lease_id: int,
    missing_fields: list[str],
    top_k: int = DEFAULT_TOP_K,
) -> list[dict]:
    """
    Search document chunks relevant to missing lease fields.

    Returns chunk text together with source document metadata.

    Retrieval respects the active baseline version when one
    has been selected for the lease.
    """

    if not missing_fields:
        return []

    missing_fields = list(dict.fromkeys(missing_fields))

    descriptions = [
        FIELD_DESCRIPTIONS.get(field, field)
        for field in missing_fields
    ]

    query_vectors = embed_texts(descriptions)

    if query_vectors is None or len(query_vectors) == 0:
        return []

    db = SessionLocal()

    try:
        selected: dict[int, dict] = {}

        for query_vec in query_vectors:
            rows_query = (
                db.query(DocumentChunk, LeaseDocument)
                .join(
                    LeaseDocument,
                    DocumentChunk.document_id == LeaseDocument.id,
                )
                .join(
                    Lease,
                    DocumentChunk.lease_id == Lease.id,
                )
                .filter(
                    DocumentChunk.lease_id == lease_id,
                    LeaseDocument.status == "completed",
                    DocumentChunk.embedding.isnot(None),
                )
            )

            # Restrict retrieval to the active baseline when selected.
            # If no active baseline exists, preserve existing behavior.
            rows_query = rows_query.filter(
                (
                    Lease.active_baseline_version.is_(None)
                )
                |
                (
                    LeaseDocument.baseline_version
                    == Lease.active_baseline_version
                )
            )

            rows = (
                rows_query
                .order_by(
                    DocumentChunk.embedding.cosine_distance(query_vec)
                )
                .limit(top_k)
                .all()
            )

            for chunk, document in rows:
                selected.setdefault(
                    chunk.id,
                    {
                        "chunk_text": chunk.chunk_text,
                        "document_id": document.id,
                        "filename": document.filename,
                        "effective_date": document.effective_date,
                        "document_type": document.document_type,
                    },
                )

                if len(selected) >= MAX_CHUNKS:
                    break

            if len(selected) >= MAX_CHUNKS:
                break

        return list(selected.values())[:MAX_CHUNKS]

    finally:
        db.close()


def retrieve_relevant_chunks(
    lease_id: int,
    field_name: str,
    top_k: int = SINGLE_FIELD_TOP_K,
) -> list[dict]:
    """Retrieve chunks relevant to one lease field."""

    return search_chunks(
        lease_id=lease_id,
        missing_fields=[field_name],
        top_k=top_k,
    )


# ============================================================
# BATCH LLM EXTRACTION
# ============================================================

@observe(name="retrieval_batch_fill")
def find_fields_in_chunks(
    missing_fields: list[str],
    chunks: list[dict],
) -> BatchFindings:
    """
    Extract values only when the excerpts support the exact
    requested contractual concept.

    Every returned value must include verbatim evidence and
    the ID of the document containing that evidence.
    """

    if not missing_fields or not chunks:
        return BatchFindings(findings=[])

    field_lines = "\n".join(
        f"- {field}: {FIELD_DESCRIPTIONS.get(field, field)}"
        for field in missing_fields
    )

    # Label each excerpt with its actual source document ID.
    excerpt_sections = []

    for index, chunk in enumerate(chunks, start=1):
        excerpt_sections.append(
            f"[SOURCE {index}]\n"
            f"Document ID: {chunk['document_id']}\n"
            f"Filename: {chunk['filename']}\n"
            f"Document type: {chunk['document_type']}\n"
            f"Effective date: {chunk['effective_date']}\n"
            f"Excerpt:\n{chunk['chunk_text']}"
        )

    excerpts = "\n\n---\n\n".join(excerpt_sections)

    return client.chat.completions.create(
        model=MODEL,
        response_model=BatchFindings,
        messages=[
            {
                "role": "system",
                "content": (
                    "You extract facts from commercial lease documents. "
                    "For every requested field, return a value only when "
                    "the supplied excerpts explicitly support that exact "
                    "contractual concept. Related concepts are not "
                    "interchangeable. For example, 'parking spaces "
                    "allotted' does not establish 'reserved parking "
                    "spaces'. A general parking allocation does not "
                    "establish how many spaces are reserved. A parking "
                    "fee does not establish a parking-space count. "
                    "Never transfer a value from one field to another "
                    "merely because the concepts are related. "
                    "Set found=true only when a specific value is "
                    "explicitly supported for the requested field. "
                    "Never guess, infer unsupported values, or invent "
                    "facts. If the requested field is absent, ambiguous, "
                    "or only indirectly suggested, set found=false, "
                    "value=null, evidence=null, and "
                    "source_document_id=null. "
                    "For every found value, return the shortest verbatim "
                    "supporting passage from the supplied excerpts in "
                    "the evidence field. Do not paraphrase or invent "
                    "quotations. Return source_document_id using the "
                    "exact Document ID shown above the excerpt containing "
                    "that evidence. Never choose a document ID based on "
                    "filename similarity or guesswork. If no exact "
                    "supporting passage is available, set found=false, "
                    "value=null, evidence=null, and "
                    "source_document_id=null. Provide a very brief "
                    "reasoning explanation (one sentence maximum). "
                    "Return exactly one finding for every requested "
                    "field using its exact field_name."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Requested fields:\n{field_lines}\n\n"
                    f"Document excerpts:\n{excerpts}"
                ),
            },
        ],
    )


# ============================================================
# SINGLE-FIELD LLM EXTRACTION
# ============================================================

def attempt_fill_from_chunks(
    field_name: str,
    chunks: list[dict],
) -> RetrievedValue:
    """
    Extract one explicitly stated field value from document chunks.

    Returns the value, evidence passage, and reasoning.
    """

    if not chunks:
        return RetrievedValue(
            found=False,
            value=None,
            evidence=None,
            reasoning="No relevant document chunks were found.",
        )

    if not _supports_requested_field(field_name, chunks):
        return RetrievedValue(
            found=False,
            value=None,
            evidence=None,
            reasoning=(
                "The excerpts do not explicitly establish reserved "
                "parking spaces. A general parking allocation is "
                "not sufficient evidence."
            ),
        )

    description = FIELD_DESCRIPTIONS.get(
        field_name,
        field_name,
    )

    context = "\n---\n".join(
        chunk["chunk_text"]
        for chunk in chunks
    )

    try:
        result = client.chat.completions.create(
            model=MODEL,
            response_model=RetrievedValue,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You extract facts from lease-document excerpts. "
                        "Return a value only when the exact requested "
                        "contractual concept is explicitly supported. "
                        "Related concepts are not interchangeable. "
                        "For example, the number of parking spaces "
                        "allotted does not establish the number of "
                        "reserved parking spaces. Do not guess or infer "
                        "unsupported values. If the value is absent, "
                        "ambiguous, or only indirectly suggested, return "
                        "found=false and value=null. "
                        "For every found value, provide the shortest "
                        "verbatim supporting passage in evidence. "
                        "Never invent or paraphrase a quotation. "
                        "If no exact evidence is available, return "
                        "found=false, value=null, evidence=null. "
                        "Briefly explain your decision in reasoning."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"Field name: {field_name}\n"
                        f"Field description: {description}\n\n"
                        f"Document excerpts:\n{context}"
                    ),
                },
            ],
        )

        return result

    except RateLimitError:
        logger.exception(
            "OpenRouter rate limit reached for field %s.",
            field_name,
        )

    except Exception:
        logger.exception(
            "Retrieval failed for field %s.",
            field_name,
        )

    return RetrievedValue(
        found=False,
        value=None,
        evidence=None,
        reasoning=(
            "Retrieval was unavailable; existing lease data preserved."
        ),
    )


# ============================================================
# SAFE RESULT APPLICATION
# ============================================================

def _apply_retrieved_value(
    resolved: dict,
    field_name: str,
    value: str,
    evidence: str,
    source_document: dict,
    reasoning: str,
) -> bool:
    """
    Apply a retrieved value only when the field is missing.

    Retrieved values remain flagged for human review.
    Source document and evidence are preserved.

    Returns True when a value was applied.
    """

    current = resolved.get(field_name)

    if not isinstance(current, dict):
        return False

    if current.get("value") is not None:
        return False

    if not isinstance(value, str) or not value.strip():
        return False

    if not isinstance(evidence, str) or not evidence.strip():
        return False

    source_text = source_document.get("chunk_text", "")

    # Defensive check: evidence must actually occur in the source chunk.
    if evidence.strip().lower() not in source_text.lower():
        logger.warning(
            "Rejected retrieved value for %s because its evidence "
            "does not match the selected source chunk.",
            field_name,
        )
        return False

    resolved[field_name] = {
        **current,
        "value": value.strip(),
        "source_document": source_document.get("filename"),
        "source_document_id": source_document.get("document_id"),
        "source_date": source_document.get("effective_date"),
        "confidence": 0.6,
        "needs_review": True,
        "conflict_with": None,
        "ai_justification": reasoning or (
            "Value retrieved from a relevant document passage. "
            "Human review is required."
        ),
        "candidates": None,
        "evidence_excerpt": evidence.strip(),
    }

    return True


# ============================================================
# MAIN BATCH RETRIEVAL FALLBACK
# ============================================================

def fill_missing_fields_via_retrieval(
    lease_id: int,
    resolved: dict,
) -> dict:
    """
    Fill missing resolved fields using semantic retrieval.

    Missing fields are processed in small batches to reduce the
    chance of LLM output-token limits being reached.

    Existing values are preserved. Retrieved values must be
    supported by exact evidence and identify the correct source document.
    """

    if not resolved:
        return resolved

    missing_fields = [
        field_name
        for field_name, info in resolved.items()
        if isinstance(info, dict)
        and info.get("value") is None
        and not info.get("needs_review")
        and not info.get("candidates")
    ]

    if not missing_fields:
        return resolved

    try:
        chunks = search_chunks(
            lease_id=lease_id,
            missing_fields=missing_fields,
        )
    except Exception:
        logger.exception(
            "Chunk search failed during retrieval for lease %s.",
            lease_id,
        )
        return resolved

    if not chunks:
        return resolved

    # Smaller batches keep each structured LLM response manageable.
    batch_size = 3

    for start in range(0, len(missing_fields), batch_size):
        field_batch = missing_fields[start:start + batch_size]

        try:
            result = find_fields_in_chunks(
                missing_fields=field_batch,
                chunks=chunks,
            )

            allowed_fields = set(field_batch)
            successfully_processed = set()

            for finding in result.findings:
                field_name = finding.field_name

                if field_name not in allowed_fields:
                    continue

                # Ignore duplicate successful findings, but allow a
                # later valid finding if an earlier one was unsuccessful.
                if field_name in successfully_processed:
                    continue

                if not finding.found:
                    continue

                value = finding.value

                if not isinstance(value, str) or not value.strip():
                    continue

                if not finding.evidence or not finding.evidence.strip():
                    continue

                # The model must identify the exact source document.
                if finding.source_document_id is None:
                    logger.warning(
                        "Rejected retrieval for %s because no source "
                        "document ID was returned.",
                        field_name,
                    )
                    continue

                # Match both source document ID and verbatim evidence.
                source_chunk = next(
                    (
                        chunk
                        for chunk in chunks
                        if chunk["document_id"]
                        == finding.source_document_id
                        and finding.evidence.strip().lower()
                        in chunk["chunk_text"].lower()
                    ),
                    None,
                )

                if source_chunk is None:
                    logger.warning(
                        "Rejected retrieval for %s because the returned "
                        "source document ID and evidence could not be "
                        "matched to a retrieved source passage.",
                        field_name,
                    )
                    continue

                # Validate the requested concept against the actual source
                # chunk supporting this particular finding.
                if not _supports_requested_field(
                    field_name,
                    [source_chunk],
                ):
                    logger.warning(
                        "Rejected retrieval for %s because the matched "
                        "source passage does not explicitly support "
                        "the requested contractual concept.",
                        field_name,
                    )
                    continue

                applied = _apply_retrieved_value(
                    resolved=resolved,
                    field_name=field_name,
                    value=finding.value,
                    evidence=finding.evidence,
                    source_document=source_chunk,
                    reasoning=finding.reasoning,
                )

                if applied:
                    successfully_processed.add(field_name)

            logger.info(
                "Retrieval batch completed for lease %s: %s fields checked.",
                lease_id,
                len(field_batch),
            )

        except RateLimitError:
            logger.exception(
                "OpenRouter rate limit reached during retrieval for lease %s. "
                "Remaining batches will be skipped.",
                lease_id,
            )
            break

        except Exception:
            # A failed batch must not prevent other batches from running.
            logger.exception(
                "Retrieval batch failed for lease %s. Batch fields: %s",
                lease_id,
                field_batch,
            )
            continue

    return resolved
