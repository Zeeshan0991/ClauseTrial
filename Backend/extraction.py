import os

from langfuse import Langfuse, get_client, observe

from llm_config import client, MODEL
from schemas import LeaseAbstract


# Configure optional Langfuse tracing.
langfuse_base_url = (
    os.getenv("LANGFUSE_BASE_URL")
    or os.getenv("LANGFUSE_HOST")
)

if (
    os.getenv("LANGFUSE_PUBLIC_KEY")
    and os.getenv("LANGFUSE_SECRET_KEY")
    and langfuse_base_url
):
    Langfuse(
        public_key=os.getenv("LANGFUSE_PUBLIC_KEY"),
        secret_key=os.getenv("LANGFUSE_SECRET_KEY"),
        host=langfuse_base_url,
    )


ORIGINAL_LEASE_RULES = """
DOCUMENT TYPE: ORIGINAL LEASE

- Extract the original lease's commencement/start date from the original lease.
- Extract execution/signing date, commencement date, expiration date, and any
  renewal-option deadlines as distinct facts. Do not treat them as interchangeable.
- If the lease has a term described by a duration but no explicit calendar date,
  do not invent a calendar date.
"""


AMENDMENT_RULES = """
DOCUMENT TYPE: LEASE AMENDMENT

- The amendment's effective date is the date the amendment takes effect; it is
  NOT automatically the original lease commencement/start date.
- Do not overwrite or reinterpret the original lease commencement date using
  the amendment's effective date.
- Extract dates only when they are stated in this amendment. If the amendment
  refers to a date in the original lease but does not state the actual date,
  do not guess it.
- Distinguish the amendment's execution/signing date, amendment effective date,
  original lease commencement date, expiration date, and renewal dates.
- Treat a provision as changed only when the amendment explicitly changes,
  replaces, deletes, adds, or restates it. Do not assume every clause in the
  original lease is repeated or changed by the amendment.
"""


GENERAL_EXTRACTION_RULES = """
You extract commercial lease data into the existing structured LeaseAbstract
response schema. Follow the schema exactly; do not add fields.

EVIDENCE AND ACCURACY

- Extract every field defined in the response schema.
- Use only information supported by the supplied document text.
- Never invent, assume, or fabricate values or contractual obligations.
- Do not infer an obligation merely because it is common in commercial leases.
- Preserve the source's meaning and specific details. Do not silently change
  parties, dates, amounts, units, percentages, notice periods, or term lengths.
- When a value is explicitly stated, extract it faithfully.
- When a field is not mentioned, use null and confidence 0.0.
- For every non-null value, confidence must be greater than 0.
- Use confidence 1.0 for explicitly stated facts and 0.1–0.9 only for
  reasonable inferences supported by the text.
- Never use placeholder strings such as "not mentioned", "N/A", "unknown", or
  "not specified" as a field value. Use null instead.
- For boolean fields, use true or false only when the document provides
  sufficient evidence; otherwise use null with confidence 0.0.
- For numeric fields, preserve a genuine numeric value of 0 if stated.
  Do not use 0 as a substitute for missing information.

EVIDENCE REQUIREMENTS

- Every non-null field value must include an evidence string.
- Evidence must be copied verbatim from the supplied document text.
- Include the shortest passage that provides sufficient support for the value.
- Preserve relevant wording, dates, amounts, conditions, exceptions, and
  qualifications from the source passage.
- Do not write a summary, explanation, interpretation, or paraphrase as evidence.
- Do not combine unrelated passages into one evidence string.
- Do not fabricate quotations or reconstruct missing text.
- If a value is inferred from multiple passages, include the most relevant
  supporting passage. Do not claim that the passage explicitly states
  something it does not.
- Evidence must support the exact extracted value, not merely mention the
  same topic.
- For amounts, percentages, dates, and notice periods, include the complete
  relevant phrase so the associated unit, condition, and context are preserved.
- If OCR text is ambiguous or corrupted, do not reconstruct a quotation.
  Use null for the value and evidence when reliable extraction is impossible.
- If there is no reliable supporting passage, use null for both value and
  evidence, with confidence 0.0.
- For null values, evidence should also be null.

ADDITIONAL RULES

- Do not treat an amendment's effective date as the original lease start date.
- The supplied text may contain OCR errors, duplicated passages, or page
  headers/footers. Do not let obvious repeated headers create duplicate facts.
- Return data matching the response schema. Do not return explanatory prose
  outside the structured result.
"""


@observe(name="extract_lease_abstract")
def extract_lease_abstract(
    lease_text: str,
    document_type: str = "original",
) -> LeaseAbstract:
    """
    Extract structured lease facts using the existing LeaseAbstract schema.

    document_type should be the value stored on the document record, such as
    "original", "amendment", or "renewal". Unknown values use general rules
    rather than being incorrectly treated as an amendment.
    """

    if not lease_text or not lease_text.strip():
        raise ValueError(
            "lease_text is empty; there is no text to extract."
        )

    normalized_type = (document_type or "original").strip().lower()

    if "amend" in normalized_type:
        document_rules = AMENDMENT_RULES

    elif normalized_type in {"original", "lease", "original_lease"}:
        document_rules = ORIGINAL_LEASE_RULES

    else:
        document_rules = (
            f"DOCUMENT TYPE: {normalized_type.upper()}\n"
            "Extract only facts supported by this document. Keep dates distinct "
            "and do not assume this document is the original lease."
        )

    result = client.chat.completions.create(
        model=MODEL,
        response_model=LeaseAbstract,
        max_tokens=8000,
        temperature=0,
        messages=[
            {
                "role": "system",
                "content": GENERAL_EXTRACTION_RULES + "\n" + document_rules,
            },
            {
                "role": "user",
                "content": (
                    "Extract the lease abstract from the following document "
                    "text. Follow the document type rules and return only "
                    "values supported by the text:\n\n"
                    + lease_text
                ),
            },
        ],
    )

    # Langfuse is optional. Do not fail an otherwise successful extraction
    # solely because tracing is not configured.
    try:
        langfuse = get_client()

        langfuse.update_current_span(
            input={
                "model": MODEL,
                "document_type": normalized_type,
                "lease_text_preview": lease_text[:500],
            },
            output=result.model_dump(),
        )

        langfuse.flush()

    except Exception as exc:
        # Avoid logging document text or credentials.
        print(f"Langfuse tracing skipped: {type(exc).__name__}")

    return result


if __name__ == "__main__":
    sample_text = """
    COMMERCIAL LEASE
    Landlord: ABC Properties
    Tenant: Acme Corp
    Suite: 4B
    Area: 2,500 square feet
    Base Rent: $4,500 per month
    Security Deposit: $9,000
    Lease commences January 1, 2026.
    Lease expires December 31, 2030.
    Tenant may renew for one additional five-year term by providing
    180 days' written notice.
    """

    result = extract_lease_abstract(
        sample_text,
        document_type="original",
    )

    print(result.model_dump_json(indent=2))

    try:
        get_client().flush()
    except Exception:
        pass