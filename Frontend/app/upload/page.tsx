
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, Select, SectionLabel } from "@/components/ui";
import DocumentUploader from "@/components/DocumentUploader";
import { api } from "@/lib/api";

type Lease = {
  id: number;
  property_name: string;
};

export default function UploadPage() {
  const [leases, setLeases] = useState<Lease[]>([]);
  const [leaseId, setLeaseId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadLeases() {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(api("/leases"));

        if (!response.ok) {
          throw new Error("Unable to load your leases.");
        }

        const data: Lease[] = await response.json();

        if (!Array.isArray(data)) {
          throw new Error("Unexpected response while loading leases.");
        }

        if (!cancelled) {
          setLeases(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Something went wrong while loading leases."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadLeases();

    return () => {
      cancelled = true;
    };
  }, []);

  const selectedLease = leases.find(
    (lease) => String(lease.id) === leaseId
  );

  return (
    <div className="max-w-2xl mx-auto px-10 py-12">
      <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">
        Documents
      </p>

      <h1 className="font-serif text-3xl text-ink mb-2">
        Upload Documents
      </h1>

      <p className="text-sm text-ink-soft mb-8">
        Add original lease documents or amendments to an existing property.
      </p>

      <Card className="p-8 space-y-6">
        <div>
          <SectionLabel>1. Select a lease</SectionLabel>

          <Select
            value={leaseId}
            onChange={(e) => setLeaseId(e.target.value)}
            disabled={loading || !!error || leases.length === 0}
          >
            <option value="">
              {loading
                ? "Loading leases..."
                : error
                  ? "Unable to load leases"
                  : leases.length === 0
                    ? "No leases available"
                    : "Select a lease..."}
            </option>

            {leases.map((lease) => (
              <option key={lease.id} value={lease.id}>
                {lease.property_name}
              </option>
            ))}
          </Select>

          {loading && (
            <p className="text-xs text-ink-soft mt-2">
              Loading your existing leases...
            </p>
          )}

          {error && (
            <p className="text-sm text-rust mt-2">
              {error}
            </p>
          )}

          {!loading && !error && leases.length === 0 && (
            <p className="text-sm text-ink-soft mt-2">
              You haven't created any leases yet.
            </p>
          )}

          <p className="text-xs text-ink-soft mt-3">
            New property?{" "}
            <Link
              href="/new"
              className="text-brass hover:underline font-medium"
            >
              Create a lease
            </Link>
          </p>
        </div>

        {selectedLease && (
          <div className="rounded-lg border border-border-soft bg-surface-raised p-4">
            <p className="text-[10px] uppercase tracking-wider font-semibold text-ink-soft mb-1">
              Selected destination
            </p>

            <p className="text-base font-medium text-ink">
              {selectedLease.property_name}
            </p>

            <p className="text-xs text-ink-soft mt-1">
              Lease #{selectedLease.id} · Documents will be added to this lease.
            </p>
          </div>
        )}

        {leaseId && (
          <div className="border-t border-border-soft pt-6">
            <SectionLabel>2. Add documents</SectionLabel>

            <DocumentUploader
              key={leaseId}
              leaseId={Number(leaseId)}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
