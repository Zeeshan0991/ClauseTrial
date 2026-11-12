
from datetime import date
from types import SimpleNamespace
from unittest.mock import patch

from resolution import resolve_lease_fields


def make_document(
    document_id,
    filename,
    effective_date,
    document_type,
    extracted_fields,
):
    return {
        "id": document_id,
        "filename": filename,
        "effective_date": effective_date,
        "document_type": document_type,
        "extracted_fields": extracted_fields,
    }


def field(value, confidence=0.95):
    return {
        "value": value,
        "confidence": confidence,
    }


def test_original_establishes_baseline():
    documents = [
        make_document(
            1,
            "original.pdf",
            date(2026, 1, 1),
            "original",
            {
                "tenant_details": {
                    "tenant_name": field("ABC Corporation"),
                },
                "financial_terms": {
                    "base_rent": field("$5,000"),
                    "cam_charges": field("$450"),
                },
            },
        ),
    ]

    result = resolve_lease_fields(documents)

    assert result["tenant_name"]["value"] == "ABC Corporation"
    assert result["base_rent"]["value"] == "$5,000"
    assert result["cam_charges"]["value"] == "$450"

    assert result["base_rent"]["needs_review"] is False


def test_amendment_changes_only_explicitly_extracted_fields():
    documents = [
        make_document(
            1,
            "original.pdf",
            date(2026, 1, 1),
            "original",
            {
                "tenant_details": {
                    "tenant_name": field("ABC Corporation"),
                },
                "financial_terms": {
                    "base_rent": field("$5,000"),
                    "cam_charges": field("$450"),
                },
            },
        ),
        make_document(
            2,
            "amendment_1.pdf",
            date(2026, 2, 1),
            "amendment",
            {
                "financial_terms": {
                    "base_rent": field("$5,500"),
                },
            },
        ),
    ]

    result = resolve_lease_fields(documents)

    assert result["base_rent"]["value"] == "$5,500"
    assert result["tenant_name"]["value"] == "ABC Corporation"
    assert result["cam_charges"]["value"] == "$450"

    assert result["base_rent"]["source_document"] == "amendment_1.pdf"
    assert result["tenant_name"]["source_document"] == "original.pdf"


def test_latest_amendment_wins():
    documents = [
        make_document(
            1,
            "original.pdf",
            date(2026, 1, 1),
            "original",
            {
                "financial_terms": {
                    "base_rent": field("$5,000"),
                },
            },
        ),
        make_document(
            2,
            "amendment_1.pdf",
            date(2026, 2, 1),
            "amendment",
            {
                "financial_terms": {
                    "base_rent": field("$5,500"),
                },
            },
        ),
        make_document(
            3,
            "amendment_2.pdf",
            date(2026, 3, 1),
            "amendment",
            {
                "financial_terms": {
                    "base_rent": field("$6,000"),
                },
            },
        ),
    ]

    result = resolve_lease_fields(documents)

    assert result["base_rent"]["value"] == "$6,000"
    assert result["base_rent"]["source_document"] == "amendment_2.pdf"


def test_low_confidence_amendment_does_not_overwrite_baseline():
    documents = [
        make_document(
            1,
            "original.pdf",
            date(2026, 1, 1),
            "original",
            {
                "financial_terms": {
                    "base_rent": field("$5,000", 0.95),
                },
            },
        ),
        make_document(
            2,
            "uncertain_amendment.pdf",
            date(2026, 2, 1),
            "amendment",
            {
                "financial_terms": {
                    "base_rent": field("$5,500", 0.45),
                },
            },
        ),
    ]

    result = resolve_lease_fields(documents)

    assert result["base_rent"]["value"] == "$5,000"
    assert result["base_rent"]["source_document"] == "original.pdf"
    assert result["base_rent"]["needs_review"] is True

    assert result["base_rent"]["candidates"][0]["value"] == "$5,500"


def test_same_date_conflict_requires_review():
    documents = [
        make_document(
            1,
            "original.pdf",
            date(2026, 1, 1),
            "original",
            {
                "financial_terms": {
                    "base_rent": field("$5,000"),
                },
            },
        ),
        make_document(
            2,
            "amendment_a.pdf",
            date(2026, 2, 1),
            "amendment",
            {
                "financial_terms": {
                    "base_rent": field("$5,500"),
                },
            },
        ),
        make_document(
            3,
            "amendment_b.pdf",
            date(2026, 2, 1),
            "amendment",
            {
                "financial_terms": {
                    "base_rent": field("$6,000"),
                },
            },
        ),
    ]

    with patch(
        "resolution.resolve_field_with_ai",
        return_value=SimpleNamespace(
            winning_value="$6,000",
            justification="The second candidate was selected.",
        ),
    ):
        result = resolve_lease_fields(documents)

    assert result["base_rent"]["value"] == "$6,000"
    assert result["base_rent"]["needs_review"] is True
    assert result["base_rent"]["candidates"] is not None
    assert "amendment_a.pdf" in result["base_rent"]["conflict_with"]


def test_multiple_originals_are_not_silently_resolved():
    documents = [
        make_document(
            1,
            "original_a.pdf",
            date(2026, 1, 1),
            "original",
            {
                "tenant_details": {
                    "tenant_name": field("ABC Corporation"),
                },
            },
        ),
        make_document(
            2,
            "original_b.pdf",
            date(2026, 2, 1),
            "original",
            {
                "tenant_details": {
                    "tenant_name": field("XYZ Corporation"),
                },
            },
        ),
    ]

    result = resolve_lease_fields(documents)

    assert result["tenant_name"]["value"] is None
    assert result["tenant_name"]["needs_review"] is True
    assert len(result["tenant_name"]["candidates"]) == 2


def test_amendment_without_original_is_tentative():
    documents = [
        make_document(
            1,
            "amendment.pdf",
            date(2026, 2, 1),
            "amendment",
            {
                "financial_terms": {
                    "base_rent": field("$5,500"),
                },
            },
        ),
    ]

    result = resolve_lease_fields(documents)

    assert result["base_rent"]["value"] == "$5,500"
    assert result["base_rent"]["needs_review"] is True
    assert "no original lease baseline" in (
        result["base_rent"]["ai_justification"].lower()
    )


def test_zero_and_false_are_valid_values():
    documents = [
        make_document(
            1,
            "original.pdf",
            date(2026, 1, 1),
            "original",
            {
                "financial_terms": {
                    "security_deposit": field(0),
                },
                "renewal_options": {
                    "has_renewal_option": field(False),
                },
            },
        ),
    ]

    result = resolve_lease_fields(documents)

    assert result["security_deposit"]["value"] == 0
    assert result["has_renewal_option"]["value"] is False


def test_amendment_before_original_is_not_applied():
    documents = [
        make_document(
            1,
            "original.pdf",
            date(2026, 2, 1),
            "original",
            {
                "financial_terms": {
                    "base_rent": field("$5,000"),
                },
            },
        ),
        make_document(
            2,
            "earlier_amendment.pdf",
            date(2026, 1, 1),
            "amendment",
            {
                "financial_terms": {
                    "base_rent": field("$5,500"),
                },
            },
        ),
    ]

    result = resolve_lease_fields(documents)

    assert result["base_rent"]["value"] == "$5,000"
    assert result["base_rent"]["needs_review"] is True
    assert result["base_rent"]["source_document"] == "original.pdf"
