
"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";
import {
  Card,
  Button,
  Input,
  Badge,
  SectionLabel,
} from "@/components/ui";
import { api } from "@/lib/api";

type Candidate = {
  filename: string;
  effective_date: string;
  value: string | number | null;
  evidence?: string | null;
};

type ResolvedField = {
  value: string | number | null;
  source_document: string | null;
  source_document_id: number | null;
  source_date: string | null;
  confidence: number | null;
  needs_review: boolean;
  conflict_with: string | null;
  ai_justification: string | null;
  evidence_excerpt?: string | null;
  candidates: Candidate[] | null;
};

type EvidenceState = {
  field: string;
  filename: string;
  text: string;
};

export default function LeaseReviewPage() {
  const params = useParams();
  const router = useRouter();
  const leaseId = params.id as string;

  const [resolved, setResolved] =
    useState<Record<string, ResolvedField> | null>(null);

  const [corrections, setCorrections] =
    useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittingField, setSubmittingField] = useState<string | null>(
    null
  );

  const [expandedEvidence, setExpandedEvidence] =
    useState<EvidenceState | null>(null);

  // Fetch resolved lease fields.
  // This function returns the data so it can be reused after an override.
  const load = useCallback(async (): Promise<
    Record<string, ResolvedField>
  > => {
    const response = await fetch(
      api(`/leases/${leaseId}/resolved`)
    );

    if (!response.ok) {
      throw new Error(
        `Failed to load resolved fields (${response.status}).`
      );
    }

    const data: Record<string, ResolvedField> =
      await response.json();

    return data;
  }, [leaseId]);

  // Initial page loading.
  useEffect(() => {
    let cancelled = false;

    async function initialLoad() {
      try {
        setLoading(true);
        setLoadError(null);

        const data = await load();

        if (!cancelled) {
          setResolved(data);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Could not load fields for review."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    initialLoad();

    return () => {
      cancelled = true;
    };
  }, [load]);

  // Save a human decision or manual correction.
  async function submitOverride(field: string, value: string) {
    const cleanedValue = value.trim();

    if (!cleanedValue) {
      setSubmitError("Please enter a value before submitting.");
      return;
    }

    if (submittingField !== null) return;

    setSubmittingField(field);
    setSubmitError(null);

    try {
      const form = new FormData();
      form.append("field_name", field);
      form.append("value", cleanedValue);

      const response = await fetch(
        api(`/leases/${leaseId}/override`),
        {
          method: "POST",
          body: form,
        }
      );

      if (!response.ok) {
        let message = `Could not save the decision (${response.status}).`;

        try {
          const data = await response.json();

          if (typeof data.detail === "string") {
            message = data.detail;
          }
        } catch {
          // Keep the default error message.
        }

        throw new Error(message);
      }

      // Refresh resolved fields after the override is saved.
      const updatedData = await load();
      setResolved(updatedData);

      setCorrections((previous) => ({
        ...previous,
        [field]: "",
      }));
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while saving."
      );
    } finally {
      setSubmittingField(null);
    }
  }

  function showEvidence(
    field: string,
    filename: string,
    evidence: string | null | undefined
  ) {
    if (!evidence?.trim()) return;

    setExpandedEvidence({
      field,
      filename,
      text: evidence,
    });
  }

  if (loading) {
    return (
      <div className="p-10 text-ink-soft flex items-center gap-3">
        <LoaderCircle size={18} className="animate-spin" />
        Loading review items...
      </div>
    );
  }

  if (loadError || !resolved) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-12">
        <p className="font-medium text-ink">
          Could not load the review page.
        </p>

        <p className="text-sm text-ink-soft mt-2">
          {loadError ?? "No resolved field data was returned."}
        </p>

        <Button
          className="mt-4"
          onClick={() => window.location.reload()}
        >
          Retry
        </Button>
      </div>
    );
  }

  const flagged = Object.entries(resolved).filter(
    ([, info]) => info.needs_review
  );

  return (
    <div className="max-w-3xl mx-auto px-5 sm:px-10 py-12">
      <Link
        href={`/leases/${leaseId}`}
        className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink mb-6"
      >
        <ArrowLeft size={14} />
        Back to lease
      </Link>

      <div className="flex items-center justify-between gap-4 mb-1">
        <h1 className="font-serif text-3xl text-ink">
          Review
        </h1>

        <Badge tone={flagged.length > 0 ? "review" : "confident"}>
          {flagged.length} Pending
        </Badge>
      </div>

      <p className="text-ink-soft mb-8">
        Review fields that need confirmation before relying on the
        resolved lease terms.
      </p>

      {submitError && (
        <div className="flex items-start gap-3 rounded-lg border border-border-soft p-4 mb-6">
          <AlertCircle
            size={18}
            className="text-ink-soft shrink-0 mt-0.5"
          />

          <p className="text-sm text-ink">
            {submitError}
          </p>
        </div>
      )}

      <div className="space-y-6">
        {flagged.map(([field, info]) => {
          const candidates = info.candidates ?? [];
          const hasConflict = candidates.length > 1;
          const isSubmitting = submittingField === field;

          return (
            <Card key={field} className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-ink-soft capitalize">
                    {field.replaceAll("_", " ")}
                  </p>

                  <h2 className="text-lg font-semibold text-ink mt-1 break-words">
                    {info.value ?? "No resolved value"}
                  </h2>
                </div>

                <Badge tone={hasConflict ? "conflict" : "review"}>
                  {hasConflict ? "Conflict" : "Review Required"}
                </Badge>
              </div>

              {hasConflict && (
                <>
                  <div className="mt-5 mb-4">
                    <SectionLabel>
                      Conflicting Candidates
                    </SectionLabel>

                    <p className="text-xs text-ink-soft mb-3">
                      These documents contain competing values for
                      the same field.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {candidates.map((candidate, index) => (
                        <div
                          key={`${candidate.filename}-${index}`}
                          className="border border-border-soft rounded-lg p-4 min-w-0"
                        >
                          <div className="flex items-start gap-2">
                            <FileText
                              size={15}
                              className="text-brass shrink-0 mt-0.5"
                            />

                            <p className="text-xs text-ink-soft break-words">
                              {candidate.filename}
                            </p>
                          </div>

                          <p className="text-base text-ink font-medium mt-3 break-words">
                            {candidate.value ?? "Not found"}
                          </p>

                          <p className="text-xs text-ink-soft mt-1">
                            Effective date:{" "}
                            {candidate.effective_date || "—"}
                          </p>

                          {candidate.evidence && (
                            <button
                              type="button"
                              onClick={() =>
                                showEvidence(
                                  field,
                                  candidate.filename,
                                  candidate.evidence
                                )
                              }
                              className="text-xs text-brass hover:underline font-medium mt-3"
                            >
                              View supporting evidence
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-brass-light/40 rounded-lg p-4 mb-4">
                    <SectionLabel>
                      AI Resolution
                    </SectionLabel>

                    <p className="text-sm text-ink font-medium mt-2">
                      Selected value: {info.value ?? "—"}
                    </p>

                    {info.ai_justification && (
                      <p className="text-sm text-ink-soft mt-2 leading-relaxed">
                        {info.ai_justification}
                      </p>
                    )}

                    <p className="text-xs text-ink-soft mt-3">
                      Confidence:{" "}
                      {Math.round((info.confidence ?? 0) * 100)}%
                    </p>

                    {info.evidence_excerpt && (
                      <button
                        type="button"
                        onClick={() =>
                          showEvidence(
                            field,
                            info.source_document ?? "Selected source",
                            info.evidence_excerpt
                          )
                        }
                        className="text-xs text-brass hover:underline font-medium mt-3"
                      >
                        View selected supporting evidence
                      </button>
                    )}
                  </div>

                  <Button
                    variant="accent"
                    onClick={() =>
                      submitOverride(field, String(info.value ?? ""))
                    }
                    disabled={
                      isSubmitting ||
                      submittingField !== null ||
                      info.value === null ||
                      info.value === ""
                    }
                  >
                    {isSubmitting ? (
                      <>
                        <LoaderCircle
                          size={15}
                          className="animate-spin"
                        />
                        Saving...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={15} />
                        Accept AI Resolution
                      </>
                    )}
                  </Button>
                </>
              )}

              {!hasConflict && (
                <div className="mt-4 mb-4">
                  <p className="text-sm text-ink font-medium">
                    Current value:{" "}
                    <span className="font-semibold">
                      {info.value ?? "—"}
                    </span>
                  </p>

                  <p className="text-xs text-ink-soft mt-1">
                    Confidence:{" "}
                    {Math.round((info.confidence ?? 0) * 100)}%
                  </p>

                  {info.ai_justification && (
                    <div className="bg-brass-light/40 rounded-lg p-4 mt-3">
                      <SectionLabel>
                        AI Explanation
                      </SectionLabel>

                      <p className="text-sm text-ink-soft mt-2 leading-relaxed">
                        {info.ai_justification}
                      </p>
                    </div>
                  )}

                  {info.evidence_excerpt && (
                    <button
                      type="button"
                      onClick={() =>
                        showEvidence(
                          field,
                          info.source_document ?? "Source document",
                          info.evidence_excerpt
                        )
                      }
                      className="text-xs text-brass hover:underline font-medium mt-3"
                    >
                      View supporting evidence
                    </button>
                  )}
                </div>
              )}

              <div className="border-t border-border-soft pt-4 mt-4">
                <SectionLabel>
                  Manual Correction
                </SectionLabel>

                <p className="text-xs text-ink-soft mb-3">
                  Enter the correct value if the extracted or
                  AI-selected value is inaccurate.
                </p>

                <div className="flex flex-col sm:flex-row gap-2">
                 <Input
                 placeholder="Enter corrected value"
                 value={corrections[field] ?? ""}
                 onChange={(event) =>
                  setCorrections((previous) => ({
                    ...previous,
                    [field]: event.target.value,
                  }))
                 }
                 disabled={submittingField !== null}
                 />

                  <Button
                    variant="ghost"
                    onClick={() =>
                      submitOverride(
                        field,
                        corrections[field] ?? ""
                      )
                    }
                    disabled={
                      submittingField !== null ||
                      !(corrections[field] ?? "").trim()
                    }
                  >
                    {isSubmitting ? "Saving..." : "Save Correction"}
                  </Button>
                </div>
              </div>
            </Card>
          );
        })}

        {flagged.length === 0 && (
          <Card className="p-10 text-center">
            <CheckCircle2
              size={32}
              className="mx-auto text-ink-soft mb-3"
            />

            <p className="text-ink font-medium">
              All fields confirmed for this lease.
            </p>

            <p className="text-sm text-ink-soft mt-2">
              There are currently no fields requiring manual review.
            </p>

            <Button
              className="mt-5"
              onClick={() =>
                router.push(`/leases/${leaseId}`)
              }
            >
              Back to Lease
            </Button>
          </Card>
        )}
      </div>

      {/* Supporting Evidence Modal */}
      {expandedEvidence && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close evidence"
            className="absolute inset-0 bg-ink/40"
            onClick={() => setExpandedEvidence(null)}
          />

          <div className="relative w-full max-w-2xl max-h-[85vh] bg-surface rounded-xl shadow-xl flex flex-col">
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-border-soft">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-brass font-semibold">
                  Supporting Evidence
                </p>

                <h2 className="text-lg font-semibold text-ink mt-1 capitalize">
                  {expandedEvidence.field.replaceAll("_", " ")}
                </h2>

                <p className="text-xs text-ink-soft mt-1 break-words">
                  {expandedEvidence.filename}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setExpandedEvidence(null)}
                aria-label="Close"
                className="p-2 rounded-md text-ink-soft hover:text-ink hover:bg-brass-light/30"
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>

            <div className="overflow-y-auto px-6 py-5">
              <p className="text-xs text-ink-soft mb-3">
                Supporting passage associated with this candidate.
                Verify it against the original document before
                relying on the value.
              </p>

              <p className="text-sm text-ink-soft leading-7 whitespace-pre-wrap break-words">
                {expandedEvidence.text}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
