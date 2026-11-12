
"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  X,
  FileText,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { Card, Badge, SectionLabel } from "@/components/ui";
import { api } from "@/lib/api";

type ResolvedField = {
  value: string | number | null;
  source_document: string | null;
  source_document_id: number | null;
  source_date: string | null;
  confidence: number | null;
  needs_review: boolean;
  conflict_with: string | null;
  ai_justification: string | null;
  evidence_excerpt: string | null;
};

type Document = {
  id: number;
  status: string;
};

type EvidenceState = {
  field: string;
  text: string;
  fullText: string;
  docName: string;
  documentId: number;
  value: string;
  loading: boolean;
  error: string | null;
  showFullText: boolean;
  isExactEvidence: boolean;
};

const GROUP_LABELS: Record<string, string[]> = {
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
};

const FIELD_KEYWORDS: Record<string, string[]> = {
  tenant_name: ["tenant name", "tenant", "lessee"],
  suite_number: ["suite number", "suite", "premises"],
  square_footage: ["square footage", "sq ft", "square feet"],
  tenant_contact_email: ["contact email", "email"],
  tenant_contact_phone: ["contact phone", "phone number", "telephone"],

  base_rent: ["base rent", "monthly rent", "rent of"],
  rent_escalation_pct: [
    "rent escalation",
    "annually",
    "annual increase",
    "anniversary",
  ],
  security_deposit: ["security deposit", "deposit"],
  cam_charges: [
    "common area maintenance",
    "cam charges",
    "cam",
    "proportionate share",
    "annual reconciliation",
  ],
  late_fee_terms: ["late fee", "overdue rent", "outstanding", "due date"],

  lease_start_date: ["lease start date", "commencement of the lease"],
  lease_end_date: ["lease end date", "lease expires", "expiration date"],
  rent_commencement_date: ["rent commencement date", "rent commences"],
  possession_date: ["possession date", "delivery of possession"],

  has_renewal_option: ["renewal option", "option to renew"],
  renewal_term_length: [
    "additional five-year",
    "renewal term",
    "five-year term",
  ],
  renewal_notice_deadline: [
    "renewal notice",
    "days before",
    "written notice",
  ],
  renewal_rent_terms: [
    "renewal rent",
    "negotiated",
    "written amendment",
  ],

  liability_insurance_minimum: [
    "liability insurance",
    "per occurrence",
  ],
  landlord_additional_insured_required: ["additional insured"],
  tenant_property_insurance_required: [
    "tenant must maintain insurance",
    "inventory",
    "personal property",
  ],

  parking_spaces_allotted: ["parking spaces", "spaces allotted"],
  parking_fee: [
    "parking is included",
    "parking fee",
    "no additional charge",
  ],
  reserved_parking_spaces: ["reserved", "individually reserved"],

  exterior_signage_allowed: [
    "exterior signage",
    "signage is permitted",
  ],
  signage_approval_required: [
    "prior written approval",
    "landlord approval",
  ],
  signage_specifications: [
    "signage specifications",
    "dimensions",
    "placement",
  ],

  assignment_allowed: ["assign this lease", "assignment"],
  subletting_allowed: ["sublet the premises", "subletting"],
  landlord_consent_required: [
    "landlord's prior written consent",
    "written consent",
  ],

  landlord_maintenance_obligations: [
    "structural repairs",
    "roof and foundation",
  ],
  tenant_maintenance_obligations: [
    "routine cleaning",
    "within the leased premises",
  ],
  hvac_maintenance_responsibility: [
    "hvac maintenance",
    "filter replacement",
    "hvac equipment",
  ],

  utilities_included_in_rent: [
    "utilities are not included",
    "utilities included",
  ],
  tenant_responsible_utilities: [
    "electricity",
    "internet",
    "telephone services",
  ],
  janitorial_services_included: [
    "janitorial services",
    "common-area cleaning",
  ],

  default_notice_period: [
    "monetary default",
    "written notice of a monetary default",
  ],
  cure_period: [
    "days after receipt",
    "days after written notice",
    "cure a monetary default",
  ],
  remedies_upon_default: [
    "remedies may include",
    "termination of the lease",
    "unpaid rent",
  ],

  ada_compliance_responsibility: [
    "ada compliance",
    "accessibility",
  ],
  environmental_compliance_responsibility: [
    "environmental compliance",
    "pre-existing building conditions",
  ],
  governing_law: ["governing law"],

  exclusivity_clause: ["exclusive-use", "exclusivity"],
  co_tenancy_requirements: ["co-tenancy"],
  right_of_first_refusal: ["right of first refusal"],
};

function cleanExtractedText(text: string): string {
  return text
    .replace(/\(cid:\d+\)/g, " ")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function getRelevantExcerpt(
  rawText: string,
  field: string,
  value: string
): string {
  const text = cleanExtractedText(rawText);

  if (!text) return "";

  const chunks = text
    .split(/\n+/)
    .flatMap((line) =>
      line
        .split(/(?<=[.!?;])\s+(?=[A-Z0-9$("'“])/)
        .map((part) => part.trim())
    )
    .filter((part) => part.length > 0);

  const keywords = FIELD_KEYWORDS[field] ?? [
    field.replaceAll("_", " "),
  ];

  const valueTokens = value
    .toLowerCase()
    .split(/[^a-z0-9@.]+/)
    .filter((token) => token.length >= 3);

  const scored = chunks.map((chunk, index) => {
    const lower = chunk.toLowerCase();
    let score = 0;

    for (const keyword of keywords) {
      if (lower.includes(keyword.toLowerCase())) {
        score += keyword.length >= 12 ? 5 : 3;
      }
    }

    if (value && lower.includes(value.toLowerCase())) {
      score += 10;
    } else {
      const matchedTokens = valueTokens.filter((token) =>
        lower.includes(token)
      );

      score += Math.min(matchedTokens.length, 4);
    }

    return { chunk, index, score };
  });

  const matches = scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  if (matches.length === 0) {
    return "A specific supporting passage could not be identified automatically. Use “View full document text” to inspect the source.";
  }

  const selected = matches
    .slice(0, 3)
    .sort((a, b) => a.index - b.index);

  return selected.map((item) => item.chunk).join("\n\n");
}

function getHighlightTerms(field: string, value: string): string[] {
  const terms = FIELD_KEYWORDS[field] ?? [];
  const result = [...terms];

  if (value.trim().length >= 2 && value.length <= 100) {
    result.unshift(value.trim());
  }

  return [...new Set(result)]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
}

export default function AbstractPage() {
  const params = useParams();
  const leaseId = params.id as string;

  const [resolved, setResolved] =
    useState<Record<string, ResolvedField> | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<EvidenceState | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const loadAbstract = useCallback(async () => {
    const [resolvedResponse, documentsResponse] = await Promise.all([
      fetch(api(`/leases/${leaseId}/resolved`)),
      fetch(api(`/leases/${leaseId}`)),
    ]);

    if (!resolvedResponse.ok) {
      throw new Error(
        `Failed to load abstract (${resolvedResponse.status}).`
      );
    }

    if (!documentsResponse.ok) {
      throw new Error(
        `Failed to load lease documents (${documentsResponse.status}).`
      );
    }

    const resolvedData = await resolvedResponse.json();
    const leaseData = await documentsResponse.json();

    const documents: Document[] = leaseData.documents ?? [];

    const processing = documents.some((document) =>
  [
    "uploaded",
    "pending",
    "processing",
    "extracting_text",
    "extracting_fields",
    "resolving",
  ].includes(document.status?.toLowerCase())
);

    return {
      resolvedData,
      processing,
    };
  }, [leaseId]);

  useEffect(() => {
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let firstLoad = true;

    async function refresh() {
      try {
        if (firstLoad && !cancelled) {
          setLoadError(null);
        }

        const result = await loadAbstract();

        if (cancelled) return;

        setResolved(result.resolvedData);
        setIsProcessing(result.processing);
        setLoadError(null);
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Could not load the lease abstract."
          );
        }
      } finally {
        firstLoad = false;

        if (!cancelled) {
          setIsRefreshing(false);
        }
      }

      if (!cancelled) {
        // Refresh every 3 seconds while processing.
        // Once processing finishes, perform one final refresh.
        if (isProcessing) {
          timeoutId = setTimeout(refresh, 3000);
        }
      }
    }

    // Use a ref-independent local polling loop.
    async function poll() {
      try {
        const result = await loadAbstract();

        if (cancelled) return;

        setResolved(result.resolvedData);
        setIsProcessing(result.processing);
        setLoadError(null);

        if (result.processing) {
          timeoutId = setTimeout(poll, 3000);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Could not load the lease abstract."
          );
        }
      }
    }

    poll();

    return () => {
      cancelled = true;

      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [loadAbstract]);

  async function openEvidence(field: string, info: ResolvedField) {
    if (!info.source_document_id) return;

    const documentId = info.source_document_id;

    setEvidence({
      field,
      text: info.evidence_excerpt ?? "",
      fullText: "",
      docName: info.source_document ?? "",
      documentId,
      value: String(info.value ?? ""),
      loading: true,
      error: null,
      showFullText: false,
      isExactEvidence: Boolean(info.evidence_excerpt?.trim()),
    });

    try {
      const response = await fetch(
        api(`/documents/${documentId}/text`)
      );

      if (!response.ok) {
        throw new Error(
          `Could not load source text (${response.status}).`
        );
      }

      const data = await response.json();
      const fullText = cleanExtractedText(data.raw_text ?? "");

      if (!fullText) {
        throw new Error(
          "The source document contains no extracted text."
        );
      }

      const hasExactEvidence = Boolean(
        info.evidence_excerpt?.trim()
      );

      const excerpt = hasExactEvidence
        ? info.evidence_excerpt!.trim()
        : getRelevantExcerpt(
            fullText,
            field,
            String(info.value ?? "")
          );

      setEvidence((current) => {
        if (
          !current ||
          current.field !== field ||
          current.documentId !== documentId
        ) {
          return current;
        }

        return {
          ...current,
          text: excerpt,
          fullText,
          loading: false,
          error: null,
          isExactEvidence: hasExactEvidence,
        };
      });
    } catch (error) {
      setEvidence((current) => {
        if (
          !current ||
          current.field !== field ||
          current.documentId !== documentId
        ) {
          return current;
        }

        return {
          ...current,
          loading: false,
          error:
            error instanceof Error
              ? error.message
              : "An unexpected error occurred while loading evidence.",
        };
      });
    }
  }

  if (loadError && !resolved) {
    return (
      <div className="p-10 text-ink">
        <p className="font-medium">
          Could not load the lease abstract.
        </p>

        <p className="text-sm text-ink-soft mt-2">
          {loadError}
        </p>

        <button
          onClick={() => window.location.reload()}
          className="mt-4 rounded-md bg-ink text-white px-4 py-2 text-sm"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!resolved) {
    return (
      <div className="p-10 text-ink-soft flex items-center gap-3">
        <LoaderCircle size={18} className="animate-spin" />
        Loading abstract...
      </div>
    );
  }

  const activeEvidenceText = evidence?.showFullText
    ? evidence.fullText
    : evidence?.text ?? "";

  return (
    <div className="flex min-h-screen">
      <div
        className={`flex-1 min-w-0 max-w-3xl mx-auto px-5 sm:px-10 py-12 ${
          evidence ? "lg:mr-[420px]" : ""
        }`}
      >
        <Link
          href={`/leases/${leaseId}`}
          className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink mb-6"
        >
          <ArrowLeft size={14} />
          Back to lease
        </Link>

        <div className="flex items-center justify-between gap-4 mb-1">
          <h1 className="font-serif text-3xl text-ink">
            Resolved Abstract
          </h1>

          <div className="flex items-center gap-2 text-xs text-ink-soft">
            {isRefreshing && (
              <LoaderCircle size={14} className="animate-spin" />
            )}
          </div>
        </div>

        <p className="text-ink-soft mb-5">
          Every field cited. Every change traced.
        </p>

        {isProcessing && (
          <div className="flex items-center gap-3 rounded-lg border border-border-soft bg-brass-light/20 px-4 py-3 mb-8">
            <LoaderCircle
              size={17}
              className="animate-spin text-brass shrink-0"
            />

            <div>
              <p className="text-sm font-medium text-ink">
                Documents are being processed
              </p>
              <p className="text-xs text-ink-soft mt-0.5">
                This abstract updates automatically when processing completes.
              </p>
            </div>
          </div>
        )}

        {loadError && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border-soft px-4 py-3 mb-8">
            <p className="text-sm text-ink-soft">
              Unable to refresh the latest abstract: {loadError}
            </p>

            <button
              onClick={() => window.location.reload()}
              className="text-xs text-brass font-medium hover:underline shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        <div className="space-y-10">
          {Object.entries(GROUP_LABELS).map(
            ([groupLabel, fieldKeys]) => {
              const groupFields = fieldKeys.filter(
                (key) => resolved[key]
              );

              if (groupFields.length === 0) return null;

              return (
                <div key={groupLabel}>
                  <SectionLabel>{groupLabel}</SectionLabel>

                  <Card className="divide-y divide-border-soft">
                    {groupFields.map((key) => {
                      const info = resolved[key];

                      if (!info) return null;

                      const hasValue =
                        info.value !== null &&
                        info.value !== undefined &&
                        String(info.value).trim() !== "";

                      return (
                        <div key={key} className="px-5 py-4">
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                              <p className="text-sm text-ink-soft capitalize">
                                {key.replaceAll("_", " ")}
                              </p>

                              <p className="text-base text-ink font-medium mt-0.5 break-words">
                                {hasValue ? (
                                  String(info.value)
                                ) : (
                                  <span className="text-ink-soft/50 font-normal">
                                    Not found
                                  </span>
                                )}
                              </p>
                            </div>

                            {info.needs_review ? (
                              <Badge tone="review">
                                Review
                              </Badge>
                            ) : hasValue ? (
                              <Badge tone="confident">
                                Confirmed
                              </Badge>
                            ) : null}
                          </div>

                          {hasValue && (
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2 text-xs text-ink-soft">
                              <span>
                                Source:{" "}
                                <span className="text-ink-soft/90">
                                  {info.source_document ?? "—"}
                                </span>

                                {info.source_date &&
                                  ` · ${info.source_date}`}
                              </span>

                              {info.confidence !== null &&
                                info.confidence !== undefined && (
                                  <span>
                                    Confidence:{" "}
                                    {Math.round(
                                      info.confidence * 100
                                    )}
                                    %
                                  </span>
                                )}

                              {info.source_document_id && (
                                <button
                                  onClick={() =>
                                    openEvidence(key, info)
                                  }
                                  className="text-brass hover:underline font-medium"
                                >
                                  View Evidence
                                </button>
                              )}
                            </div>
                          )}

                          {info.ai_justification && (
                            <p className="text-xs text-ink-soft italic mt-2 bg-brass-light/40 rounded px-3 py-2">
                              AI reasoning:{" "}
                              {info.ai_justification}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </Card>
                </div>
              );
            }
          )}
        </div>
      </div>

      {evidence && (
        <>
          <button
            type="button"
            aria-label="Close evidence panel"
            className="fixed inset-0 z-40 bg-ink/20 cursor-default"
            onClick={() => setEvidence(null)}
          />

          <aside
            className="fixed right-0 top-0 z-50 h-full w-full sm:w-[420px] bg-surface border-l border-border shadow-xl flex flex-col animate-in slide-in-from-right duration-200"
            aria-label="Evidence panel"
          >
            <div className="flex items-center justify-between gap-3 px-6 py-5 border-b border-border-soft">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-brass tracking-wider uppercase">
                  Evidence
                </p>

                <p className="text-sm text-ink-soft mt-1 truncate">
                  {evidence.docName}
                </p>
              </div>

              <button
                onClick={() => setEvidence(null)}
                aria-label="Close evidence"
                className="shrink-0 p-2 rounded-md text-ink-soft hover:text-ink hover:bg-brass-light/30"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-6 py-4 border-b border-border-soft">
              <p className="text-xs text-ink-soft uppercase tracking-wide">
                Selected field
              </p>

              <h2 className="text-lg font-semibold text-ink mt-1 capitalize">
                {evidence.field.replaceAll("_", " ")}
              </h2>

              <p className="text-sm text-ink-soft mt-1 break-words">
                Extracted value:{" "}
                <span className="font-medium text-ink">
                  {evidence.value || "Not found"}
                </span>
              </p>
            </div>

            <div className="px-6 py-4 flex items-center justify-between gap-3 border-b border-border-soft">
              <div className="flex items-center gap-2 text-sm font-medium text-ink">
                <FileText size={16} />

                {evidence.showFullText
                  ? "Full document text"
                  : "Relevant excerpt"}
              </div>

              {!evidence.loading &&
                !evidence.error &&
                evidence.fullText && (
                  <button
                    onClick={() =>
                      setEvidence((current) =>
                        current
                          ? {
                              ...current,
                              showFullText:
                                !current.showFullText,
                            }
                          : current
                      )
                    }
                    className="text-xs text-brass hover:underline font-medium shrink-0"
                  >
                    {evidence.showFullText
                      ? "Show relevant excerpt"
                      : "View full document text"}
                  </button>
                )}
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {evidence.loading ? (
                <div className="flex items-center gap-3 text-sm text-ink-soft py-4">
                  <LoaderCircle
                    size={18}
                    className="animate-spin"
                  />
                  Loading source document...
                </div>
              ) : evidence.error ? (
                <div className="rounded-lg border border-border-soft p-4">
                  <p className="text-sm font-medium text-ink">
                    Evidence could not be loaded
                  </p>

                  <p className="text-sm text-ink-soft mt-2">
                    {evidence.error}
                  </p>
                </div>
              ) : (
                <>
                  {!evidence.showFullText && (
                    <p className="text-xs text-ink-soft mb-3">
                      {evidence.isExactEvidence
                        ? "Supporting passage saved during document extraction and resolution."
                        : "Relevant context selected automatically because no exact supporting passage was saved. Verify the original document before relying on this value."}
                    </p>
                  )}

                  <HighlightedText
                    text={activeEvidenceText}
                    terms={getHighlightTerms(
                      evidence.field,
                      evidence.value
                    )}
                  />
                </>
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  );
}

function HighlightedText({
  text,
  terms,
}: {
  text: string;
  terms: string[];
}) {
  if (!text) {
    return (
      <p className="text-sm text-ink-soft leading-relaxed">
        No supporting passage is available.
      </p>
    );
  }

  const escapedTerms = terms
    .filter((term) => term.trim().length >= 2)
    .map((term) =>
      term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    );

  if (escapedTerms.length === 0) {
    return (
      <p className="text-sm text-ink-soft leading-relaxed whitespace-pre-wrap break-words">
        {text}
      </p>
    );
  }

  const pattern = new RegExp(
    `(${escapedTerms.join("|")})`,
    "gi"
  );

  const parts = text.split(pattern);

  return (
    <p className="text-sm text-ink-soft leading-7 whitespace-pre-wrap break-words">
      {parts.map((part, index) => {
        const isMatch = terms.some(
          (term) => term.toLowerCase() === part.toLowerCase()
        );

        return isMatch ? (
          <mark
            key={index}
            className="bg-brass-light text-ink rounded px-0.5 font-medium"
          >
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        );
      })}
    </p>
  );
}
