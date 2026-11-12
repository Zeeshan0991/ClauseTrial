
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, AlertCircle, RefreshCw } from "lucide-react";
import { Card, Badge, Button } from "@/components/ui";
import { api } from "@/lib/api";

type DocRow = {
  id: number;
  filename: string;
  document_type: string;
  effective_date: string | null;
  status: string;
  lease_id: number;
  property_name: string | null;
};

function formatDocumentType(type: string): string {
  const normalized = type?.toLowerCase().trim();

  if (normalized === "original") return "Original";
  if (normalized === "amendment") return "Amendment";

  return normalized
    ? normalized.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : "Unspecified type";
}

function formatDate(date: string | null): string {
  if (!date) return "Date not provided";

  const match = date.match(/^(\d{4}-\d{2}-\d{2})/);

  return match ? match[1] : date;
}

function statusTone(status: string): "confident" | "conflict" | "neutral" {
  const normalized = status?.toLowerCase();

  if (normalized === "completed" || normalized === "resolved") {
    return "confident";
  }

  if (normalized === "failed") {
    return "conflict";
  }

  return "neutral";
}

export default function DocumentsPage() {
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadDocuments() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(api("/documents"));

      if (!response.ok) {
        throw new Error(
          `Unable to load documents (HTTP ${response.status}).`
        );
      }

      const data: unknown = await response.json();

      if (!Array.isArray(data)) {
        throw new Error("The documents API returned an unexpected response.");
      }

      setDocs(data as DocRow[]);
    } catch (err) {
      console.error("Failed to load documents:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading documents."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDocuments();
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-6 sm:px-10 py-12">
      <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">
        Documents
      </p>

      <div className="flex items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="font-serif text-3xl text-ink">All Documents</h1>
          <p className="text-sm text-ink-soft mt-2">
            All uploaded lease documents, including originals and amendments.
          </p>
        </div>

        {!loading && !error && (
          <p className="text-sm text-ink-soft shrink-0">
            {docs.length} {docs.length === 1 ? "document" : "documents"}
          </p>
        )}
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div
            className="p-8 text-sm text-ink-soft"
            role="status"
            aria-live="polite"
          >
            Loading documents...
          </div>
        ) : error ? (
          <div className="px-6 py-12 text-center">
            <AlertCircle
              size={28}
              className="mx-auto mb-3 text-ink-soft"
            />
            <h2 className="text-base font-medium text-ink">
              Could not load documents
            </h2>
            <p className="text-sm text-ink-soft mt-2 mb-5">{error}</p>
            <Button onClick={() => void loadDocuments()}>
              <RefreshCw size={14} className="mr-2" />
              Try again
            </Button>
          </div>
        ) : docs.length === 0 ? (
          <div className="px-8 py-16 text-center">
            <FileText
              size={30}
              className="mx-auto mb-3 text-ink-soft"
            />
            <h2 className="text-base font-medium text-ink">
              No documents yet
            </h2>
            <p className="text-sm text-ink-soft mt-2">
              Upload a lease document to see it listed here.
            </p>
            <Link
              href="/new"
              className="inline-block mt-5 text-sm font-medium text-ink underline underline-offset-4"
            >
              Create a lease
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-border-soft">
            {docs.map((doc) => (
              <Link
                key={doc.id}
                href={`/leases/${doc.lease_id}`}
                className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-surface-raised transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText
                    size={18}
                    className="text-ink-soft shrink-0"
                  />

                  <div className="min-w-0">
                    <p className="text-sm text-ink font-medium truncate">
                      {doc.filename || "Untitled document"}
                    </p>

                    <p className="text-xs text-ink-soft mt-1 truncate">
                      {doc.property_name || `Lease #${doc.lease_id}`}
                      {" · "}
                      {formatDocumentType(doc.document_type)}
                      {" · "}
                      {formatDate(doc.effective_date)}
                    </p>
                  </div>
                </div>

                <Badge
                  tone={statusTone(doc.status)}
                  >
                  {doc.status || "unknown"}
                </Badge>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
