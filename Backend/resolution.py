
from datetime import date, datetime
from math import isfinite

from resolution_ai import resolve_field_with_ai


# ============================================================
# FIELD GROUPS
# ============================================================

FIELD_GROUPS = {
    "tenant_details": [
        "tenant_name",
        "suite_number",
        "square_footage",
        "tenant_contact_email",
        "tenant_contact_phone",
    ],
    "financial_terms": [
        "base_rent",
        "rent_escalation_pct",
        "security_deposit",
        "cam_charges",
        "late_fee_terms",
    ],
    "key_dates": [
        "lease_start_date",
        "lease_end_date",
        "rent_commencement_date",
        "possession_date",
    ],
    "renewal_options": [
        "has_renewal_option",
        "renewal_term_length",
        "renewal_notice_deadline",
        "renewal_rent_terms",
    ],
    "insurance_requirements": [
        "liability_insurance_minimum",
        "landlord_additional_insured_required",
        "tenant_property_insurance_required",
    ],
    "parking_rights": [
        "parking_spaces_allotted",
        "parking_fee",
        "reserved_parking_spaces",
    ],
    "signage_rights": [
        "exterior_signage_allowed",
        "signage_approval_required",
        "signage_specifications",
    ],
    "assignment_subletting": [
        "assignment_allowed",
        "subletting_allowed",
        "landlord_consent_required",
    ],
    "maintenance_repairs": [
        "landlord_maintenance_obligations",
        "tenant_maintenance_obligations",
        "hvac_maintenance_responsibility",
    ],
    "utilities_services": [
        "utilities_included_in_rent",
        "tenant_responsible_utilities",
        "janitorial_services_included",
    ],
    "default_remedies": [
        "default_notice_period",
        "cure_period",
        "remedies_upon_default",
    ],
    "legal_compliance": [
        "ada_compliance_responsibility",
        "environmental_compliance_responsibility",
        "governing_law",
    ],
    "additional_terms": [
        "exclusivity_clause",
        "co_tenancy_requirements",
        "right_of_first_refusal",
    ],
}


# ============================================================
# CONFIGURATION
# ============================================================

CONFIDENCE_THRESHOLD = 0.7

VALID_DOCUMENT_TYPES = {
    "original",
    "amendment",
}


# ============================================================
# DATE HELPERS
# ============================================================

def _date_sort_key(value) -> int:
    """Convert supported date values into an integer for sorting."""

    if isinstance(value, datetime):
        return value.date().toordinal()

    if isinstance(value, date):
        return value.toordinal()

    if isinstance(value, str):
        try:
            return date.fromisoformat(value).toordinal()
        except ValueError as exc:
            raise ValueError(
                f"Invalid effective date: {value!r}. "
                "Expected YYYY-MM-DD."
            ) from exc

    raise ValueError(
        f"Unsupported effective date: {value!r}"
    )


# ============================================================
# FIELD HELPERS
# ============================================================

def _empty_field() -> dict:
    return {
        "value": None,
        "source_document": None,
        "source_document_id": None,
        "source_date": None,
        "confidence": None,
        "needs_review": False,
        "conflict_with": None,
        "ai_justification": None,
        "candidates": None,
        "evidence_excerpt": None,
    }


def _normalize_confidence(value) -> float:
    try:
        confidence = float(value)
    except (TypeError, ValueError, OverflowError):
        return 0.0

    if not isfinite(confidence):
        return 0.0

    return max(0.0, min(1.0, confidence))


def _same_value(first, second) -> bool:
    """Compare values without treating False as None or zero."""

    return type(first) is type(second) and first == second


def _merge_candidates(*candidate_groups) -> list:
    """Combine candidate lists without duplicating identical candidates."""

    merged = []
    seen = set()

    for group in candidate_groups:
        for candidate in group or []:
            identity = (
                candidate.get("document_id"),
                candidate.get("effective_date"),
                candidate.get("value"),
            )

            marker = repr(identity)

            if marker not in seen:
                seen.add(marker)
                merged.append(candidate)

    return merged


def _extract_candidates(documents: list[dict]) -> dict:
    """
    Collect valid extracted candidates by field.

    None values and zero-confidence candidates are ignored.
    Numeric zero and boolean False are preserved.
    Supporting evidence is carried into the resolution process.
    """

    candidates_by_field = {
        field: []
        for fields in FIELD_GROUPS.values()
        for field in fields
    }

    for doc in documents:
        extracted = doc.get("extracted_fields") or {}

        for group_name, fields in FIELD_GROUPS.items():
            group_data = extracted.get(group_name) or {}

            for field in fields:
                field_data = group_data.get(field)

                if not isinstance(field_data, dict):
                    continue

                value = field_data.get("value")

                confidence = _normalize_confidence(
                    field_data.get("confidence", 0.0)
                )

                if value is None or confidence <= 0:
                    continue

                candidates_by_field[field].append({
                    "filename": doc.get("filename"),
                    "document_id": doc.get("id"),
                    "effective_date": doc["effective_date"],
                    "document_type": doc["document_type"],
                    "value": value,
                    "confidence": confidence,
                    "evidence": field_data.get("evidence"),
                })

    # Keep candidate order consistent across resolution and review.
    for field_candidates in candidates_by_field.values():
        field_candidates.sort(key=_candidate_sort_key)

    return candidates_by_field


def _candidate_sort_key(candidate):
    """Sort candidates chronologically with document ID as tie-breaker."""

    document_id = candidate.get("document_id")

    return (
        _date_sort_key(candidate["effective_date"]),
        document_id if document_id is not None else -1,
    )


def _best_candidate(candidates: list[dict]) -> dict:
    """Select the highest-confidence candidate deterministically."""

    return max(
        candidates,
        key=lambda candidate: (
            candidate["confidence"],
            candidate.get("document_id") or -1,
        ),
    )


def _field_from_candidate(
    candidate: dict,
    needs_review: bool = False,
    justification: str | None = None,
    candidates: list | None = None,
) -> dict:
    """Convert an extracted candidate into a resolved field."""

    return {
        "value": candidate["value"],
        "source_document": candidate.get("filename"),
        "source_document_id": candidate.get("document_id"),
        "source_date": candidate.get("effective_date"),
        "confidence": candidate["confidence"],
        "needs_review": (
            needs_review
            or candidate["confidence"] < CONFIDENCE_THRESHOLD
        ),
        "conflict_with": None,
        "ai_justification": justification,
        "candidates": candidates,
        "evidence_excerpt": candidate.get("evidence"),
    }


# ============================================================
# DOCUMENT VALIDATION
# ============================================================

def _validate_documents(documents: list[dict]) -> None:
    for doc in documents:
        if not isinstance(doc, dict):
            raise ValueError(
                "Every document must be represented as a dictionary."
            )

        if doc.get("effective_date") is None:
            raise ValueError(
                "Every document must contain an effective_date."
            )

        if not isinstance(doc.get("extracted_fields"), dict):
            raise ValueError(
                f"Document {doc.get('filename')!r} must contain "
                "extracted_fields as a dictionary."
            )

        document_type = (
            doc.get("document_type") or ""
        ).strip().lower()

        if document_type not in VALID_DOCUMENT_TYPES:
            raise ValueError(
                f"Unsupported document_type {document_type!r} "
                f"for document {doc.get('filename')!r}. "
                "Expected 'original' or 'amendment'."
            )

        doc["document_type"] = document_type

        _date_sort_key(doc["effective_date"])


# ============================================================
# BASELINE RESOLUTION
# ============================================================

def _resolve_ambiguous_originals(
    resolved: dict,
    candidates_by_field: dict,
) -> dict:
    """
    Multiple originals cannot establish a reliable baseline.

    No original is silently selected. Original candidates remain
    available for human review.
    """

    for field in resolved:
        original_candidates = [
            candidate
            for candidate in candidates_by_field[field]
            if candidate["document_type"] == "original"
        ]

        resolved[field]["needs_review"] = True

        resolved[field]["ai_justification"] = (
            "Multiple completed original leases exist for this lease. "
            "The accepted baseline is ambiguous. Confirm which original "
            "should establish the lease terms before resolving fields."
        )

        if original_candidates:
            resolved[field]["candidates"] = original_candidates

    return resolved


def _resolve_without_original(
    resolved: dict,
    candidates_by_field: dict,
) -> dict:
    """
    Amendments without an original can provide tentative values,
    but cannot establish a complete lease baseline.
    """

    for field, candidates in candidates_by_field.items():
        amendment_candidates = [
            candidate
            for candidate in candidates
            if candidate["document_type"] == "amendment"
        ]

        if not amendment_candidates:
            continue

        latest_date = max(
            _date_sort_key(candidate["effective_date"])
            for candidate in amendment_candidates
        )

        latest_candidates = [
            candidate
            for candidate in amendment_candidates
            if _date_sort_key(candidate["effective_date"]) == latest_date
        ]

        distinct_values = []

        for candidate in latest_candidates:
            if not any(
                _same_value(candidate["value"], existing)
                for existing in distinct_values
            ):
                distinct_values.append(candidate["value"])

        winner = _best_candidate(latest_candidates)

        if len(distinct_values) > 1:
            resolved[field] = _field_from_candidate(
                winner,
                needs_review=True,
                justification=(
                    "No original lease baseline exists, and multiple "
                    "amendments contain conflicting values for this "
                    "field on the same effective date."
                ),
                candidates=latest_candidates,
            )
        else:
            resolved[field] = _field_from_candidate(
                winner,
                needs_review=True,
                justification=(
                    "This value was extracted from an amendment, but "
                    "no original lease baseline exists. Confirm the "
                    "value against the complete lease documents."
                ),
            )

    return resolved


# ============================================================
# SAME-DATE AMENDMENT CONFLICTS
# ============================================================

def _resolve_same_date_conflict(
    field: str,
    same_date_candidates: list[dict],
    previous: dict,
) -> dict:
    """
    Resolve conflicting amendments sharing an effective date.

    AI may recommend a candidate, but the result always requires
    human review. Previous review candidates are preserved.
    """

    fallback = _best_candidate(same_date_candidates)

    result = (
        dict(previous)
        if previous.get("value") is not None
        else _field_from_candidate(fallback)
    )

    all_candidates = _merge_candidates(
        previous.get("candidates"),
        same_date_candidates,
    )

    result["needs_review"] = True
    result["candidates"] = all_candidates

    result["conflict_with"] = ", ".join(
        candidate.get("filename") or "Unknown document"
        for candidate in same_date_candidates
    )

    result["ai_justification"] = (
        "Multiple amendments contain different values for this field "
        "on the same effective date. Human review is required."
    )

    try:
        ai_result = resolve_field_with_ai(
            field,
            same_date_candidates,
        )

        winning_candidate = next(
            (
                candidate
                for candidate in same_date_candidates
                if _same_value(
                    candidate["value"],
                    ai_result.winning_value,
                )
            ),
            None,
        )

        if winning_candidate is None:
            raise ValueError(
                "AI returned a value that does not match "
                "any extracted candidate."
            )

        result = _field_from_candidate(
            winning_candidate,
            needs_review=True,
            justification=(
                "AI recommended this candidate, but conflicting "
                "same-date amendment values require human confirmation. "
                f"{ai_result.justification}"
            ),
            candidates=all_candidates,
        )

        result["conflict_with"] = ", ".join(
            candidate.get("filename") or "Unknown document"
            for candidate in same_date_candidates
            if candidate is not winning_candidate
        )

    except Exception as exc:
        result["ai_justification"] = (
            "Automatic conflict resolution was unavailable. "
            "The previous resolved value was retained where available. "
            "Please review the candidates manually. "
            f"Details: {type(exc).__name__}"
        )

    result["needs_review"] = True

    return result


# ============================================================
# APPLY AMENDMENTS
# ============================================================

def _apply_amendments(
    resolved: dict,
    candidates_by_field: dict,
    baseline_date,
) -> dict:
    """
    Apply amendments chronologically over the original baseline.

    Low-confidence amendments do not overwrite established values.
    Earlier-than-baseline amendments remain flagged for review.
    Unresolved review warnings are preserved across later amendments.
    """

    baseline_sort_key = _date_sort_key(baseline_date)

    for field, candidates in candidates_by_field.items():
        amendment_candidates = [
            candidate
            for candidate in candidates
            if candidate["document_type"] == "amendment"
        ]

        if not amendment_candidates:
            continue

        earlier_candidates = [
            candidate
            for candidate in amendment_candidates
            if _date_sort_key(candidate["effective_date"])
            < baseline_sort_key
        ]

        has_earlier_warning = bool(earlier_candidates)

        if earlier_candidates:
            resolved[field]["needs_review"] = True

            resolved[field]["candidates"] = _merge_candidates(
                resolved[field].get("candidates"),
                earlier_candidates,
            )

            resolved[field]["ai_justification"] = (
                "An amendment has an effective date earlier than the "
                "original lease baseline. It was not applied automatically. "
                "Please verify the document dates and relationship."
            )

        applicable = [
            candidate
            for candidate in amendment_candidates
            if _date_sort_key(candidate["effective_date"])
            >= baseline_sort_key
        ]

        grouped = {}

        for candidate in applicable:
            date_key = _date_sort_key(candidate["effective_date"])
            grouped.setdefault(date_key, []).append(candidate)

        for date_key in sorted(grouped):
            same_date_candidates = grouped[date_key]

            distinct_values = []

            for candidate in same_date_candidates:
                if not any(
                    _same_value(candidate["value"], existing)
                    for existing in distinct_values
                ):
                    distinct_values.append(candidate["value"])

            if len(distinct_values) > 1:
                previous = resolved[field]

                resolved[field] = _resolve_same_date_conflict(
                    field,
                    same_date_candidates,
                    previous,
                )

                continue

            winner = _best_candidate(same_date_candidates)

            if winner["confidence"] < CONFIDENCE_THRESHOLD:
                previous = resolved[field]

                previous["needs_review"] = True

                previous["candidates"] = _merge_candidates(
                    previous.get("candidates"),
                    same_date_candidates,
                )

                previous["ai_justification"] = (
                    "A later amendment contains a low-confidence "
                    "candidate for this field. The previous resolved "
                    "value was retained until the amendment is reviewed. "
                    "The amendment's supporting evidence is available "
                    "in the candidate details."
                )

                continue

            previous = resolved[field]

            # A valid amendment updates the resolved value.
            updated = _field_from_candidate(winner)

            # Preserve earlier-than-baseline warnings.
            if has_earlier_warning:
                updated["needs_review"] = True

                updated["candidates"] = _merge_candidates(
                    earlier_candidates,
                    previous.get("candidates"),
                    updated.get("candidates"),
                )

                updated["ai_justification"] = (
                    "The resolved value was updated by a later "
                    "amendment. However, an earlier-than-baseline "
                    "amendment was also found and remains flagged "
                    "for manual review."
                )

            # Preserve unresolved conflicts or other review warnings.
            elif previous.get("needs_review"):
                updated["needs_review"] = True

                updated["candidates"] = _merge_candidates(
                    previous.get("candidates"),
                    updated.get("candidates"),
                )

                updated["ai_justification"] = (
                    "A later amendment updated the resolved value, "
                    "but an earlier review warning remains unresolved. "
                    "Please inspect the candidate history."
                )

            resolved[field] = updated

    return resolved


# ============================================================
# MAIN RESOLUTION FUNCTION
# ============================================================

def resolve_lease_fields(documents: list[dict]) -> dict:
    """
    Resolve a lease using an original baseline and amendment overlays.

    Rules:
    1. Exactly one original establishes the baseline.
    2. Multiple originals create an ambiguous baseline.
    3. No original means amendment values are tentative.
    4. Amendments are applied chronologically.
    5. Amendments only update explicitly extracted fields.
    6. Missing values do not erase existing values.
    7. Low-confidence amendments do not overwrite established values.
    8. Same-date conflicting amendments require human review.
    9. Valid zero and False values are preserved.
    10. Human overrides are applied separately by resolved_service.py.

    This function expects resolved_service.py to filter documents
    to the active baseline version before calling it.
    """

    resolved = {
        field: _empty_field()
        for fields in FIELD_GROUPS.values()
        for field in fields
    }

    if not documents:
        return resolved

    _validate_documents(documents)

    originals = [
        doc
        for doc in documents
        if doc["document_type"] == "original"
    ]

    candidates_by_field = _extract_candidates(documents)

    if len(originals) > 1:
        return _resolve_ambiguous_originals(
            resolved,
            candidates_by_field,
        )

    if len(originals) == 0:
        return _resolve_without_original(
            resolved,
            candidates_by_field,
        )

    original = originals[0]
    baseline_date = original["effective_date"]

    for field, candidates in candidates_by_field.items():
        original_candidates = [
            candidate
            for candidate in candidates
            if candidate["document_type"] == "original"
        ]

        if not original_candidates:
            continue

        resolved[field] = _field_from_candidate(
            original_candidates[0]
        )

    return _apply_amendments(
        resolved=resolved,
        candidates_by_field=candidates_by_field,
        baseline_date=baseline_date,
    )
