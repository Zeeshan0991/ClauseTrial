
"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { Page, PageHeader } from "@/components/Page";
import { Card } from "@/components/ui";
import { StatusBadge } from "@/components/StatusBadge";
import {
  EmptyState,
  ErrorState,
  SkeletonRows,
} from "@/components/feedback";
import { DeleteAction } from "@/components/DeleteAction";
import { useApi } from "@/lib/useApi";
import { formatDate } from "@/lib/format";

type DocRow = {
  id: number;
  lease_id: number;
  property_name: string | null;
  filename: string;
  document_type: string;
  effective_date: string | null;
  status: string;
};

const isFinished = (status: string) => {
  const normalized = status?.toLowerCase();

  return normalized === "completed" || normalized === "failed";
};

function formatDocumentType(type: string): string {
  const normalized = type?.toLowerCase().trim();

  if (normalized === "original") return "Original";
  if (normalized === "amendment") return "Amendment";

  return normalized
    ? normalized
        .replace(/[_-]+/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : "Unspecified type";
}

export default function DocumentsPage() {
  const {
    data,
    error,
    loading,
    reload,
  } = useApi<DocRow[]>("/documents");

  const docs = data ?? [];

  return (
    <Page>
      <PageHeader
        eyebrow="Documents"
        title="All documents"
        description={
          data
            ? `${docs.length} ${
                docs.length === 1 ? "document" : "documents"
              } across all leases.`
            : undefined
        }
      />

      <Card className="overflow-hidden">
        {error && !data ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <SkeletonRows rows={5} />
        ) : docs.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No documents yet"
            description="Documents you upload to a lease will appear here."
          />
        ) : (
          <div className="divide-y divide-border-soft">
            {docs.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center gap-3 pr-3 transition-colors hover:bg-surface-raised"
              >
                <Link
                  href={`/leases/${doc.lease_id}/documents/${doc.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 px-5 py-3.5"
                >
                  <FileText
                    size={16}
                    className="shrink-0 text-ink-soft"
                    aria-hidden
                  />

                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink">
                      {doc.filename || "Untitled document"}
                    </span>

                    <span className="block truncate text-xs text-ink-soft">
                      {doc.property_name ?? `Lease #${doc.lease_id}`}
                      {" · "}
                      {formatDocumentType(doc.document_type)}
                      {" · "}
                      {formatDate(doc.effective_date)}
                    </span>
                  </span>
                </Link>

                <StatusBadge
                  kind="document"
                  status={doc.status || "unknown"}
                />

                <DeleteAction
                  compact
                  path={`/documents/${doc.id}`}
                  label={`Delete ${doc.filename || "document"}`}
                  title="Delete this document?"
                  description={
                    isFinished(doc.status)
                      ? "This permanently removes the document, its extracted data and its stored file. The lease and its other documents are kept, and the lease's resolved values are recalculated without it."
                      : "This document is still being processed, or got stuck. Deleting it discards any partial results. The lease and its other documents are kept."
                  }
                  successTitle="Document deleted"
                  onDeleted={reload}
                />
              </div>
            ))}
          </div>
        )}
      </Card>
    </Page>
  );
}
