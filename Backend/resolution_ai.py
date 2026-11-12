
"""AI-assisted resolution of conflicting lease field candidates."""

from langfuse import observe

from llm_config import client, MODEL
from schemas import FieldResolution


@observe(name="resolve_field_with_ai")
def resolve_field_with_ai(
    field_name: str,
    candidates: list[dict],
) -> FieldResolution:
    if not candidates:
        raise ValueError("At least one candidate is required.")

    candidate_sections = []

    for index, candidate in enumerate(candidates, start=1):
        filename = candidate.get("filename") or "Unknown document"
        effective_date = candidate.get("effective_date") or "Unknown date"
        value = candidate.get("value")
        evidence = candidate.get("evidence") or candidate.get(
            "evidence_excerpt"
        )

        section = [
            f"SOURCE {index}",
            f"Filename: {filename}",
            f"Effective date: {effective_date}",
            f"Candidate value: {value!r}",
            f"Supporting evidence: {evidence or 'Not provided'}",
        ]

        candidate_sections.append("\n".join(section))

    candidate_text = "\n\n".join(candidate_sections)

    return client.chat.completions.create(
        model=MODEL,
        response_model=FieldResolution,
        messages=[
            {
                "role": "system",
                "content": (
                    "You are an expert commercial lease analyst. "
                    "Your task is to resolve conflicting candidate values "
                    "for a specific lease field.\n\n"

                    "Apply these rules carefully:\n"
                    "1. A later document supersedes an earlier value only "
                    "when its text explicitly addresses the requested field "
                    "or clearly changes the relevant contractual provision.\n"
                    "2. Do not assume that a later amendment changes every "
                    "term in the original lease.\n"
                    "3. Give priority to explicit contractual language and "
                    "supporting evidence, not document dates alone.\n"
                    "4. Do not invent missing contractual language or facts.\n"
                    "5. Select a winning value only when the supplied "
                    "candidates establish which value controls.\n"
                    "6. If the evidence is insufficient or ambiguous, "
                    "explain the uncertainty and do not claim that one "
                    "candidate definitively controls.\n"
                    "7. The winning value must correspond exactly to one "
                    "of the supplied candidate values. Do not create a "
                    "new value or paraphrase a candidate.\n\n"

                    "Explain your reasoning in one or two concise sentences. "
                    "Reference the relevant document names and evidence "
                    "where available."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Requested lease field: {field_name}\n\n"
                    f"Candidate documents and evidence:\n\n{candidate_text}"
                ),
            },
        ],
    )
