from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from io import BytesIO


# -----------------------------
# Fields displayed in Excel
# -----------------------------
FIELD_GROUPS = {
    "Tenant Details": [
        "tenant_name",
        "suite_number",
        "square_footage",
        "tenant_contact_email",
        "tenant_contact_phone",
    ],

    "Financial Terms": [
        "base_rent",
        "rent_escalation_pct",
        "security_deposit",
        "cam_charges",
        "late_fee_terms",
    ],

    "Key Dates": [
        "lease_start_date",
        "lease_end_date",
        "rent_commencement_date",
        "possession_date",
    ],

    "Renewal Options": [
        "has_renewal_option",
        "renewal_term_length",
        "renewal_notice_deadline",
        "renewal_rent_terms",
    ],

    "Insurance Requirements": [
        "liability_insurance_minimum",
        "landlord_additional_insured_required",
        "tenant_property_insurance_required",
    ],

    # -----------------------------
    # NEW GROUPS
    # -----------------------------

    "Parking Rights": [
        "parking_spaces_allotted",
        "parking_fee",
        "reserved_parking_spaces",
    ],

    "Signage Rights": [
        "exterior_signage_allowed",
        "signage_approval_required",
        "signage_specifications",
    ],

    "Assignment & Subletting": [
        "assignment_allowed",
        "subletting_allowed",
        "landlord_consent_required",
    ],

    "Maintenance & Repairs": [
        "landlord_maintenance_obligations",
        "tenant_maintenance_obligations",
        "hvac_maintenance_responsibility",
    ],

    "Utilities & Services": [
        "utilities_included_in_rent",
        "tenant_responsible_utilities",
        "janitorial_services_included",
    ],

    "Default & Remedies": [
        "default_notice_period",
        "cure_period",
        "remedies_upon_default",
    ],

    "Legal & Compliance": [
        "ada_compliance_responsibility",
        "environmental_compliance_responsibility",
        "governing_law",
    ],

    "Additional Terms": [
        "exclusivity_clause",
        "co_tenancy_requirements",
        "right_of_first_refusal",
    ],
}


# -----------------------------
# Build Excel Lease Abstract
# -----------------------------
def build_lease_excel(property_name: str, resolved: dict) -> BytesIO:
    wb = Workbook()

    ws = wb.active
    ws.title = "Lease Abstract"

    # -----------------------------
    # Styles
    # -----------------------------
    header_font = Font(
        bold=True,
        color="FFFFFF",
    )

    header_fill = PatternFill(
        start_color="2F5597",
        end_color="2F5597",
        fill_type="solid",
    )

    review_fill = PatternFill(
        start_color="FFF3CD",
        end_color="FFF3CD",
        fill_type="solid",
    )

    group_font = Font(
        bold=True,
        size=12,
    )

    # -----------------------------
    # Title
    # -----------------------------
    ws.append([f"Lease Abstract — {property_name}"])

    ws["A1"].font = Font(
        bold=True,
        size=14,
    )

    ws.append([])

    # -----------------------------
    # Column headers
    # -----------------------------
    ws.append(
        [
            "Field",
            "Value",
            "Source Document",
            "Source Date",
            "Confidence",
        ]
    )

    for cell in ws[3]:
        cell.font = header_font
        cell.fill = header_fill

    # -----------------------------
    # Lease fields
    # -----------------------------
    row_num = 4

    for group_name, fields in FIELD_GROUPS.items():

        # Group heading
        ws.cell(
            row=row_num,
            column=1,
            value=group_name,
        ).font = group_font

        row_num += 1

        # Fields inside group
        for field in fields:

            info = resolved.get(field, {})

            row = [
                field.replace("_", " ").title(),
                info.get("value") or "—",
                info.get("source_document") or "—",
                info.get("source_date") or "—",
                (
                    info.get("confidence")
                    if info.get("confidence") is not None
                    else "—"
                ),
            ]

            ws.append(row)

            # Highlight fields requiring human review
            if info.get("needs_review"):
                for cell in ws[row_num]:
                    cell.fill = review_fill

            row_num += 1

    # -----------------------------
    # Column widths
    # -----------------------------
    for col in ["A", "B", "C", "D", "E"]:
        ws.column_dimensions[col].width = 28

    # -----------------------------
    # Save to memory
    # -----------------------------
    buffer = BytesIO()

    wb.save(buffer)

    buffer.seek(0)

    return buffer