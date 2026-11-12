from typing import Optional

from pydantic import BaseModel, Field


class FieldValue(BaseModel):
    value: Optional[str] = None
    confidence: float = Field(ge=0.0, le=1.0)
    evidence: Optional[str] = None


class TenantDetails(BaseModel):
    tenant_name: FieldValue
    suite_number: FieldValue
    square_footage: FieldValue
    tenant_contact_email: FieldValue
    tenant_contact_phone: FieldValue


class FinancialTerms(BaseModel):
    base_rent: FieldValue
    rent_escalation_pct: FieldValue
    security_deposit: FieldValue
    cam_charges: FieldValue
    late_fee_terms: FieldValue


class KeyDates(BaseModel):
    lease_start_date: FieldValue
    lease_end_date: FieldValue
    rent_commencement_date: FieldValue
    possession_date: FieldValue


class RenewalOptions(BaseModel):
    has_renewal_option: FieldValue
    renewal_term_length: FieldValue
    renewal_notice_deadline: FieldValue
    renewal_rent_terms: FieldValue


class InsuranceRequirements(BaseModel):
    liability_insurance_minimum: FieldValue
    landlord_additional_insured_required: FieldValue
    tenant_property_insurance_required: FieldValue


class FieldResolution(BaseModel):
    winning_value: str
    justification: str


class ParkingRights(BaseModel):
    parking_spaces_allotted: FieldValue
    parking_fee: FieldValue
    reserved_parking_spaces: FieldValue


class SignageRights(BaseModel):
    exterior_signage_allowed: FieldValue
    signage_approval_required: FieldValue
    signage_specifications: FieldValue


class AssignmentSubletting(BaseModel):
    assignment_allowed: FieldValue
    subletting_allowed: FieldValue
    landlord_consent_required: FieldValue


class MaintenanceRepairs(BaseModel):
    landlord_maintenance_obligations: FieldValue
    tenant_maintenance_obligations: FieldValue
    hvac_maintenance_responsibility: FieldValue


class UtilitiesServices(BaseModel):
    utilities_included_in_rent: FieldValue
    tenant_responsible_utilities: FieldValue
    janitorial_services_included: FieldValue


class DefaultRemedies(BaseModel):
    default_notice_period: FieldValue
    cure_period: FieldValue
    remedies_upon_default: FieldValue


class LegalCompliance(BaseModel):
    ada_compliance_responsibility: FieldValue
    environmental_compliance_responsibility: FieldValue
    governing_law: FieldValue


class AdditionalTerms(BaseModel):
    exclusivity_clause: FieldValue
    co_tenancy_requirements: FieldValue
    right_of_first_refusal: FieldValue


class LeaseAbstract(BaseModel):
    tenant_details: TenantDetails
    financial_terms: FinancialTerms
    key_dates: KeyDates
    renewal_options: RenewalOptions
    insurance_requirements: InsuranceRequirements
    parking_rights: ParkingRights
    signage_rights: SignageRights
    assignment_subletting: AssignmentSubletting
    maintenance_repairs: MaintenanceRepairs
    utilities_services: UtilitiesServices
    default_remedies: DefaultRemedies
    legal_compliance: LegalCompliance
    additional_terms: AdditionalTerms