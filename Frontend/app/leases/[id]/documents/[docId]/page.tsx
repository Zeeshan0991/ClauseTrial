
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { Card, Badge, Select, SectionLabel } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";

type FieldCell = {
  value: string | null;
  confidence: number;
  evidence?: string | null;
};

type DocDetail = {
  id: number;
  lease_id: number;
  property_name: string | null;
  filename: string;
  document_type: string;
  effective_date: string;
  status: string;
  extracted_fields: Record<string, Record<string, FieldCell>> | null;
  raw_text: string | null;
};

type Sibling = {
  id: number;
  filename: string;
  document_type: string;
  effective_date: string;
};

type DiffResult = {
  document_a: { filename: string; effective_date: string };
  document_b: { filename: string; effective_date: string };
  fields: Record<
    string,
    { value_a: string | null; value_b: string | null }
  >;
};

const label = (s: string) => s.replaceAll("_", " ");

const real = (v: string | null) =>
  !!v && v.trim().toLowerCase() !== "not mentioned";

const PROCESSING_STATUSES = [
  "uploaded",
  "pending",
  "processing",
  "extracting_text",
  "extracting_fields",
  "resolving",
];

export default function DocumentPage() {
  const params = useParams();
  const router = useRouter();

  const leaseId = params.id as string;
  const docId = params.docId as string;

  const [doc, setDoc] = useState<DocDetail | null>(null);
  const [siblings, setSiblings] = useState<Sibling[]>([]);
  const [compareId, setCompareId] = useState("");
  const [diff, setDiff] = useState<DiffResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [reprocessing, setReprocessing] = useState(false);
  const [reprocessError, setReprocessError] = useState("");

  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState("");

  const compareRequestRef = useRef(0);

  const loadDocument = useCallback(
    async (showLoading = false) => {
      if (showLoading) {
        setLoading(true);
      }

      try {
        const [docRes, leaseRes] = await Promise.all([
          fetch(api(`/documents/${docId}`)),
          fetch(api(`/leases/${leaseId}`)),
        ]);

        if (!docRes.ok) {
          if (docRes.status === 404) {
            setNotFound(true);
            setDoc(null);
            return;
          }

          throw new Error("Could not load document details.");
        }

        const documentData: DocDetail = await docRes.json();
        setDoc(documentData);
        setNotFound(false);
        setLoadError("");

        if (leaseRes.ok) {
          const lease = await leaseRes.json();

          setSiblings(
            (lease.documents ?? []).filter(
              (d: Sibling) => String(d.id) !== docId
            )
          );
        }
      } catch (error) {
        setLoadError(
          error instanceof Error
            ? error.message
            : "Could not load document details. Check that the backend is running."
        );
      } finally {
        if (showLoading) {
          setLoading(false);
        }
      }
    },
    [docId, leaseId]
  );

  // Load the document and its sibling documents.
  useEffect(() => {
    setDoc(null);
    setSiblings([]);
    setDiff(null);
    setCompareId("");
    setNotFound(false);
    setLoadError("");
    setReprocessError("");
    setCompareError("");
    setLoading(true);

    void loadDocument(true);
  }, [loadDocument]);

  // Refresh document information while processing is underway.
  useEffect(() => {
    if (!doc) return;

    const status = doc.status.toLowerCase();

    if (!PROCESSING_STATUSES.includes(status)) return;

    let cancelled = false;
    let timeout: ReturnType<typeof setTimeout>;

    const poll = async () => {
      if (cancelled) return;

      await loadDocument();

      if (cancelled) return;

      timeout = setTimeout(poll, 3000);
    };

    timeout = setTimeout(poll, 3000);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [doc?.status, loadDocument]);

  async function handleReprocess() {
    if (!doc || reprocessing) return;

    setReprocessing(true);
    setReprocessError("");

    try {
      const res = await fetch(api(`/documents/${doc.id}/reprocess`), {
        method: "POST",
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        const message =
          typeof data?.detail === "string"
            ? data.detail
            : "The document could not be queued for reprocessing.";

        setReprocessError(message);
        return;
      }

      // The backend accepted the request.
      router.push(`/leases/${leaseId}`);
    } catch {
      setReprocessError(
        "Could not connect to the backend. Check that the backend and Celery worker are running, then try again."
      );
    } finally {
      setReprocessing(false);
    }
  }

  async function runCompare(otherId: string) {
    // Invalidate any comparison request that is still running.
    const requestId = ++compareRequestRef.current;

    setCompareId(otherId);
    setDiff(null);
    setCompareError("");

    if (!otherId) {
      setCompareLoading(false);
      return;
    }

    const other = siblings.find((d) => String(d.id) === otherId);

    if (!other || !doc) return;

    // The diff endpoint expects (earlier, later).
    const [a, b] =
      doc.effective_date <= other.effective_date
        ? [doc.id, other.id]
        : [other.id, doc.id];

    setCompareLoading(true);

    try {
      const res = await fetch(
        api(
          `/leases/${leaseId}/diff?document_id_a=${a}&document_id_b=${b}`
        )
      );

      if (!res.ok) {
        throw new Error("Could not compare these documents. Please try again.");
      }

      const result: DiffResult = await res.json();

      // Ignore stale responses from earlier selections.
      if (requestId !== compareRequestRef.current) return;

      setDiff(result);
    } catch (error) {
      if (requestId !== compareRequestRef.current) return;

      setCompareError(
        error instanceof Error
          ? error.message
          : "Could not connect to the backend to compare documents."
      );
    } finally {
      if (requestId === compareRequestRef.current) {
        setCompareLoading(false);
      }
    }
  }

  if (loading) {
    return <div className="p-10 text-ink-soft">Loading document...</div>;
  }

  if (notFound) {
    return (
      <div className="p-10 text-ink-soft">
        <p>Document not found.</p>
        <Link
          href={`/leases/${leaseId}`}
          className="inline-flex items-center gap-1 mt-4 text-sm text-brass hover:underline"
        >
          <ArrowLeft size={14} />
          Back to lease
        </Link>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="p-10">
        <p className="text-ink-soft">
          {loadError || "Could not load this document."}
        </p>
        <button
          type="button"
          onClick={() => void loadDocument(true)}
          className="mt-3 text-sm text-brass hover:underline"
        >
          Try again
        </button>
      </div>
    );
  }

  const groups = Object.entries(doc.extracted_fields ?? {})
    .map(([group, fields]) => ({
      title: label(group),
      rows: Object.entries(fields).filter(
        ([, field]) => field.value && field.confidence > 0
      ),
    }))
    .filter((group) => group.rows.length > 0);

  const entries = diff ? Object.entries(diff.fields) : [];

  const changed = entries.filter(
    ([, field]) =>
      real(field.value_a) &&
      real(field.value_b) &&
      field.value_a !== field.value_b
  );

  const added = entries.filter(
    ([, field]) => !real(field.value_a) && real(field.value_b)
  );

  const canReprocess = ["completed", "failed"].includes(
    doc.status.toLowerCase()
  );

  const isProcessing = PROCESSING_STATUSES.includes(
    doc.status.toLowerCase()
  );

  return (
    <div className="max-w-4xl mx-auto px-10 py-12">
      <Link
        href={`/leases/${leaseId}`}
        className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink mb-6"
      >
        <ArrowLeft size={14} />
        Back to {doc.property_name ?? "lease"}
      </Link>

      <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">
        {doc.document_type === "original" ? "Original lease" : "Amendment"} ·{" "}
        {formatDate(doc.effective_date)}
      </p>

      <div className="flex items-start justify-between gap-4 mb-4">
        <h1 className="font-serif text-3xl text-ink break-words">
          {doc.filename}
        </h1>

        <Badge
          tone={
            doc.status.toLowerCase() === "completed"
              ? "confident"
              : doc.status.toLowerCase() === "failed"
                ? "conflict"
                : "neutral"
          }
        >
          {doc.status}
        </Badge>
      </div>

      {isProcessing && (
        <div
          role="status"
          className="mb-6 rounded-lg border border-border-soft bg-surface-raised px-4 py-3 text-sm text-ink-soft"
        >
          Document processing is underway. This page will update automatically
          when extraction finishes.
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-rust/30 bg-rust/5 px-4 py-3 text-sm text-rust"
        >
          {loadError}
        </div>
      )}

      {canReprocess && (
        <div className="mb-8">
          <button
            type="button"
            onClick={handleReprocess}
            disabled={reprocessing}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-border-soft bg-white px-4 py-2.5 text-sm font-medium text-ink shadow-sm transition hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RotateCcw
              size={15}
              className={reprocessing ? "animate-spin" : ""}
            />
            {reprocessing ? "Queuing reprocess..." : "Reprocess document"}
          </button>

          <p className="mt-2 text-xs text-ink-soft">
            Run extraction again using the original uploaded PDF.
          </p>
        </div>
      )}

      {reprocessError && (
        <div
          role="alert"
          className="mb-8 rounded-lg border border-rust/30 bg-rust/5 px-4 py-3 text-sm text-rust"
        >
          {reprocessError}
        </div>
      )}

      <section className="mb-10">
        <SectionLabel>What changed</SectionLabel>

        <Card className="p-5">
          <Select
            value={compareId}
            onChange={(e) => void runCompare(e.target.value)}
          >
            <option value="">Compare with another document...</option>

            {siblings.map((sibling) => (
              <option key={sibling.id} value={sibling.id}>
                {sibling.document_type === "original"
                  ? "Original"
                  : "Amendment"}{" "}
                · {formatDate(sibling.effective_date)} · {sibling.filename}
              </option>
            ))}
          </Select>

          {compareLoading && (
            <p className="mt-4 text-sm text-ink-soft">
              Comparing documents...
            </p>
          )}

          {compareError && (
            <p role="alert" className="mt-4 text-sm text-rust">
              {compareError}
            </p>
          )}

          {diff && (
            <div className="mt-5">
              <p className="text-xs text-ink-soft mb-1">
                {diff.document_a.filename} (
                {formatDate(diff.document_a.effective_date)}) →{" "}
                {diff.document_b.filename} (
                {formatDate(diff.document_b.effective_date)})
              </p>

              <p className="text-xs text-ink-faint mb-3">
                Fields the later document doesn&apos;t mention are unchanged by
                it.
              </p>

              {changed.length === 0 && added.length === 0 ? (
                <p className="text-sm text-ink-soft">
                  No differences in extracted values.
                </p>
              ) : (
                <div className="divide-y divide-border-soft">
                  {changed.map(([field, values]) => (
                    <div key={field} className="py-3">
                      <p className="text-xs text-ink-soft capitalize">
                        {label(field)}
                      </p>

                      <p className="text-sm mt-0.5">
                        <span className="text-rust line-through">
                          {values.value_a}
                        </span>
                        <span className="mx-2 text-ink-soft">→</span>
                        <span className="text-forest font-medium">
                          {values.value_b}
                        </span>
                      </p>
                    </div>
                  ))}

                  {added.map(([field, values]) => (
                    <div key={field} className="py-3">
                      <p className="text-xs text-ink-soft capitalize">
                        {label(field)}
                      </p>

                      <p className="text-sm mt-0.5 flex items-center gap-2">
                        <span className="text-forest font-medium">
                          {values.value_b}
                        </span>
                        <Badge tone="neutral">New</Badge>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      </section>

      <section className="mb-10">
        <SectionLabel>Extracted from this document</SectionLabel>

        {groups.length === 0 ? (
          <Card className="p-6 text-sm text-ink-soft">
            {doc.status.toLowerCase() === "completed"
              ? "No fields were extracted from this document."
              : "No extracted fields are available yet."}
          </Card>
        ) : (
          <div className="space-y-5">
            {groups.map((group) => (
              <Card
                key={group.title}
                className="divide-y divide-border-soft"
              >
                <p className="px-5 py-3 text-[11px] font-semibold text-ink-faint tracking-wider uppercase">
                  {group.title}
                </p>

                {group.rows.map(([field, fieldData]) => (
                  <div key={field} className="px-5 py-3">
                    <div className="flex items-start justify-between gap-6">
                      <span className="text-sm text-ink-soft capitalize">
                        {label(field)}
                      </span>

                      <span className="text-sm text-ink font-medium text-right break-words">
                        {fieldData.value}
                        <span className="block text-[11px] text-ink-faint font-normal">
                          {Math.round(fieldData.confidence * 100)}% confidence
                        </span>
                      </span>
                    </div>

                    {fieldData.evidence && (
                      <div className="mt-3 rounded-md bg-surface-raised px-3 py-2.5">
                        <p className="text-[10px] font-semibold tracking-wider uppercase text-ink-faint mb-1">
                          Supporting evidence
                        </p>
                        <p className="text-xs text-ink-soft leading-relaxed whitespace-pre-wrap">
                          {fieldData.evidence}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionLabel>Full text</SectionLabel>

        <Card className="overflow-hidden">
          <details>
            <summary className="px-5 py-3.5 text-sm text-brass cursor-pointer hover:bg-surface-raised">
              Show extracted text (
              {(doc.raw_text ?? "").length.toLocaleString()} characters)
            </summary>

            <pre className="px-5 py-4 text-xs text-ink-soft whitespace-pre-wrap break-words border-t border-border-soft max-h-[480px] overflow-y-auto font-sans">
              {doc.raw_text || "No extracted text is available."}
            </pre>
          </details>
        </Card>
      </section>
    </div>
  );
}
