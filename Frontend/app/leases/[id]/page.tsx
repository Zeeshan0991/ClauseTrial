"use client";

import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Upload,
  Download,
  ListChecks,
  FileText,
  CheckCircle2,
  Circle,
  History,
  ArrowRight,
  Clock,
} from "lucide-react";
import { Card, Button, Badge, SectionLabel } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { DeleteAction } from "@/components/DeleteAction";

type Document = {
  id: number;
  filename: string;
  document_type: string;
  effective_date: string;
  status: string;
};

type LeaseDetail = {
  id: number;
  property_name: string;
  tenant_name: string | null;
  documents: Document[];
};

type ResolvedField = {
  value: string | number | null;
  source_document: string | null;
  source_document_id: number | null;
  source_date: string | null;
  confidence: number | null;
  needs_review: boolean;
  conflict_with: string | null;
  ai_justification?: string | null;
  evidence_excerpt?: string | null;
};

type HistoryRecord = {
  id: number;
  field_name: string;
  previous_value: unknown;
  new_value: unknown;
  change_type: string;
  source_document_id: number | null;
  source_document: string | null;
  effective_date: string | null;
  reason: string | null;
  evidence_excerpt: string | null;
  created_at: string | null;
};

const API_URL = API_BASE;

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  if (typeof value === "object") {
    return JSON.stringify(value);
  }

  return String(value);
}

function formatFieldName(fieldName: string): string {
  return fieldName
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function changeTypeLabel(changeType: string): string {
  switch (changeType.toLowerCase()) {
    case "original":
      return "Original Lease";
    case "amendment":
      return "Amendment";
    case "override":
      return "Human Review";
    default:
      return "Resolution Update";
  }
}

function changeTypeTone(
  changeType: string
): "confident" | "review" | "neutral" {
  switch (changeType.toLowerCase()) {
    case "original":
      return "confident";
    case "amendment":
      return "review";
    default:
      return "neutral";
  }
}

export default function LeaseDetail() {
  const params = useParams();
  const leaseId = params.id as string;

  const [lease, setLease] = useState<LeaseDetail | null>(null);
  const [resolved, setResolved] =
    useState<Record<string, ResolvedField> | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    async function loadHistory() {
      try {
        const response = await fetch(
          `${API_URL}/leases/${leaseId}/history`
        );

        if (!response.ok) {
          throw new Error("Unable to load resolution history.");
        }

        const data: HistoryRecord[] = await response.json();

        if (!cancelled) {
          setHistory(data);
          setHistoryError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setHistoryError(
            err instanceof Error
              ? err.message
              : "An unexpected error occurred."
          );
        }
      } finally {
        if (!cancelled) {
          setHistoryLoading(false);
        }
      }
    }

    async function load() {
      try {
        const leaseRes = await fetch(
          `${API_URL}/leases/${leaseId}`
        );

        if (!leaseRes.ok) {
          throw new Error("Failed to load lease details.");
        }

        const leaseData: LeaseDetail = await leaseRes.json();

        if (cancelled) return;

        setLease(leaseData);
        setError(null);

        const stillProcessing = leaseData.documents.some(
          (doc) =>
            doc.status !== "completed" &&
            doc.status !== "failed"
        );

        if (stillProcessing) {
          timer = setTimeout(load, 3000);
          return;
        }

        const resolvedRes = await fetch(
          `${API_URL}/leases/${leaseId}/resolved`
        );

        if (!resolvedRes.ok) {
          throw new Error("Failed to load resolved lease data.");
        }

        const resolvedData: Record<string, ResolvedField> =
          await resolvedRes.json();

        if (cancelled) return;

        setResolved(resolvedData);

        // Refresh history after all documents finish processing.
        await loadHistory();
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "An unexpected error occurred."
          );
        }
      }
    }

    // Load existing history immediately, even while documents process.
    void loadHistory();

    // Start lease loading and automatic processing polling.
    void load();

    return () => {
      cancelled = true;

      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [leaseId]);

  if (error && !lease) {
    return (
      <div className="p-10">
        <p className="text-rust">{error}</p>
        <p className="text-sm text-ink-soft mt-2">
          Make sure your FastAPI backend is running at{" "}
          {API_URL}.
        </p>
      </div>
    );
  }

  if (!lease) {
    return (
      <div className="p-10 text-ink-soft">
        Loading lease details...
      </div>
    );
  }

  const reviewCount = resolved
    ? Object.values(resolved).filter(
        (field) => field.needs_review
      ).length
    : 0;

  const overallStatus = reviewCount > 0 ? "review" : "resolved";

  const isProcessing = lease.documents.some(
    (doc) =>
      doc.status !== "completed" && doc.status !== "failed"
  );

  const overviewFields = [
    { label: "Lease Start", key: "lease_start_date" },
    { label: "Lease End", key: "lease_end_date" },
    { label: "Base Rent", key: "base_rent" },
    { label: "Suite", key: "suite_number" },
    { label: "Area", key: "square_footage" },
  ];

  return (
    <div className="max-w-5xl mx-auto px-10 py-12">
      {/* Header */}
      <div className="flex items-start justify-between mb-10 pb-8 border-b border-border-soft">
        <div>
          <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">
            Property
          </p>

          <h1 className="font-serif text-3xl text-ink">
            {lease.property_name}
          </h1>

          {lease.tenant_name && (
            <p className="text-ink-soft mt-1.5">
              Tenant: {lease.tenant_name}
            </p>
          )}

          <div className="mt-3">
            <Badge
              tone={
                isProcessing
                  ? "review"
                  : overallStatus === "resolved"
                    ? "confident"
                    : "review"
              }
            >
              {isProcessing
                ? "Processing Documents"
                : overallStatus === "resolved"
                  ? "Resolved"
                  : `Needs Review · ${reviewCount}`}
            </Badge>
          </div>

          {error && (
            <p className="text-xs text-rust mt-2">{error}</p>
          )}
        </div>

        <div className="flex gap-2 shrink-0">
          <Link href={`/leases/${leaseId}/upload`}>
            <Button variant="ghost">
              <Upload
                size={15}
                className="inline mr-1.5 -mt-0.5"
              />
              Upload Amendment
            </Button>
          </Link>

          <a
            href={`${API_URL}/leases/${leaseId}/export`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Button variant="ghost">
              <Download
                size={15}
                className="inline mr-1.5 -mt-0.5"
              />
              Export
            </Button>
          </a>

          <Link href={`/leases/${leaseId}/review`}>
            <Button>
              <ListChecks
                size={15}
                className="inline mr-1.5 -mt-0.5"
              />
              Review
            </Button>
          </Link>

          <DeleteAction
            path={`/leases/${leaseId}`}
            label="Delete lease"
            title={`Delete ${lease.property_name}?`}
            description={`This permanently deletes the lease, its ${lease.documents.length} ${
              lease.documents.length === 1 ? "document" : "documents"
            } (the original and any amendments), their extracted data, and any manual corrections. This cannot be undone.`}
            successTitle="Lease deleted"
            redirectTo="/leases"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-8">
        {/* Left: Overview */}
        <div className="col-span-2 space-y-8">
          <div>
            <SectionLabel>Lease Overview</SectionLabel>

            <Card className="divide-y divide-border-soft">
              {overviewFields.map((field) => (
                <div
                  key={field.key}
                  className="flex items-center justify-between px-5 py-3.5"
                >
                  <span className="text-sm text-ink-soft">
                    {field.label}
                  </span>

                  <span className="text-sm text-ink font-medium">
                    {resolved?.[field.key]?.value ?? "—"}
                  </span>
                </div>
              ))}
            </Card>

            <Link
              href={`/leases/${leaseId}/abstract`}
              className="inline-block mt-3 text-sm text-brass hover:underline"
            >
              View full abstract →
            </Link>
          </div>
        </div>

        {/* Right: Document Timeline */}
        <div>
          <SectionLabel>Document Timeline</SectionLabel>

          {lease.documents.length === 0 ? (
            <p className="text-sm text-ink-soft mt-4">
              No documents have been uploaded yet.
            </p>
          ) : (
            <div className="relative pl-5">
              <div className="absolute left-[7px] top-1 bottom-1 w-px bg-border" />

              {lease.documents.map((doc) => (
                <Link
                  key={doc.id}
                  href={`/leases/${leaseId}/documents/${doc.id}`}
                  className="relative block pb-6 last:pb-0 group"
                >
                  <div className="absolute -left-5 top-1 w-3.5 h-3.5 rounded-full bg-surface border-2 border-brass" />

                  <p className="text-xs text-ink-soft">
                    {doc.effective_date
                      ? formatDate(doc.effective_date)
                      : "Date unavailable"}
                  </p>

                  <p className="text-sm text-ink font-medium mt-0.5 flex items-center gap-1.5 group-hover:text-brass transition-colors">
                    <FileText
                      size={13}
                      className="text-ink-soft"
                    />
                    {doc.document_type === "original"
                      ? "Original Lease"
                      : "Amendment"}
                  </p>

                  <p className="text-xs text-ink-soft mt-0.5 truncate">
                    {doc.filename}
                  </p>

                  <div className="mt-1">
                    {doc.status === "completed" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-forest">
                        <CheckCircle2 size={12} />
                        Processed
                      </span>
                    ) : doc.status === "failed" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-rust">
                        <Circle size={12} />
                        Failed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber">
                        <Circle size={12} />
                        Processing
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Resolution History */}
      <div className="mt-12">
        <div className="flex items-center justify-between mb-5">
          <div>
            <SectionLabel>Resolution History</SectionLabel>
            <p className="text-sm text-ink-soft mt-1">
              A record of changes made to the resolved lease terms.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-ink-soft">
            <History size={15} />
            {history.length}{" "}
            {history.length === 1 ? "change" : "changes"}
          </div>
        </div>

        <Card className="p-0 overflow-hidden">
          {historyLoading ? (
            <div className="p-6 text-sm text-ink-soft">
              Loading resolution history...
            </div>
          ) : historyError ? (
            <div className="p-6">
              <p className="text-sm text-rust">{historyError}</p>
              <button
                onClick={() => window.location.reload()}
                className="text-sm text-brass hover:underline mt-2"
              >
                Reload page
              </button>
            </div>
          ) : history.length === 0 ? (
            <div className="p-8 text-center">
              <div className="w-11 h-11 rounded-full bg-surface flex items-center justify-center mx-auto mb-3">
                <History
                  size={19}
                  className="text-ink-soft"
                />
              </div>

              <p className="text-sm font-medium text-ink">
                No resolution history yet
              </p>

              <p className="text-xs text-ink-soft mt-1">
                Changes to lease terms will appear here as documents
                are processed or fields are reviewed.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border-soft">
              {history.map((record) => (
                <div
                  key={record.id}
                  className="px-5 py-5"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-ink">
                        {formatFieldName(record.field_name)}
                      </h3>

                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <Badge tone={changeTypeTone(record.change_type)}>
                          {changeTypeLabel(record.change_type)}
                        </Badge>

                        {record.effective_date && (
                          <span className="text-xs text-ink-soft inline-flex items-center gap-1">
                            <Clock size={12} />
                            Effective {formatDate(record.effective_date)}
                          </span>
                        )}
                      </div>
                    </div>

                    {record.created_at && (
                      <span className="text-[11px] text-ink-soft shrink-0">
                        {new Date(record.created_at).toLocaleString()}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 mt-4">
                    <div className="min-w-0 flex-1 bg-surface rounded-lg px-3 py-2.5">
                      <p className="text-[10px] uppercase tracking-wider text-ink-soft mb-1">
                        Previous value
                      </p>

                      <p className="text-sm text-ink break-words">
                        {displayValue(record.previous_value)}
                      </p>
                    </div>

                    <ArrowRight
                      size={16}
                      className="text-brass shrink-0"
                    />

                    <div className="min-w-0 flex-1 bg-surface rounded-lg px-3 py-2.5">
                      <p className="text-[10px] uppercase tracking-wider text-ink-soft mb-1">
                        New value
                      </p>

                      <p className="text-sm text-ink font-semibold break-words">
                        {displayValue(record.new_value)}
                      </p>
                    </div>
                  </div>

                  {/* Source Document, Reason and Supporting Evidence */}
                  {(record.source_document ||
                    record.reason ||
                    record.evidence_excerpt) && (
                    <div className="mt-4 space-y-3">
                      {record.source_document && (
                        <div className="flex items-center gap-2 text-xs text-ink-soft">
                          <FileText size={13} />

                          <span>
                            Source document: {record.source_document}
                          </span>

                          {record.source_document_id && (
                            <Link
                              href={`/leases/${leaseId}/documents/${record.source_document_id}`}
                              className="text-brass hover:underline"
                            >
                              View document
                            </Link>
                          )}
                        </div>
                      )}

                      {record.reason && (
                        <div>
                          <p className="text-xs font-semibold text-ink mb-1">
                            {record.change_type === "override"
                              ? "Reviewer Note"
                              : "AI Explanation"}
                          </p>

                          <p className="text-xs text-ink-soft leading-relaxed">
                            {record.reason}
                          </p>
                        </div>
                      )}

                      {record.evidence_excerpt && (
                        <div className="rounded-lg border border-border-soft bg-surface p-4">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-brass mb-2">
                            Supporting Document Evidence
                          </p>

                          <p className="text-sm text-ink-soft leading-relaxed whitespace-pre-wrap">
                            {record.evidence_excerpt}
                          </p>
                        </div>
                      )}

                      {!record.evidence_excerpt &&
                        record.change_type !== "override" && (
                          <p className="text-xs text-ink-soft italic">
                            No exact supporting passage was located
                            automatically. Check the source document
                            before relying on this value.
                          </p>
                        )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}