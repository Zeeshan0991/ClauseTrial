"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Plus,
  Upload,
  Building2,
  FileCheck2,
  AlertTriangle,
  GitMerge,
} from "lucide-react";
import { Card, Button, Badge } from "@/components/ui";
import { api } from "@/lib/api";

type Stats = {
  active_leases: number;
  documents_processed: number;
  fields_needing_review: number;
  recent_conflicts: number;
};

type LeaseSummary = {
  id: number;
  property_name: string;
  document_count: number;
  status: "processing" | "review" | "resolved" | "failed";
  last_updated: string | null;
};

function StatBlock({
  value,
  label,
  icon: Icon,
  tone,
}: {
  value: number;
  label: string;
  icon: React.ElementType;
  tone?: "amber" | "rust";
}) {
  const valueColor =
    tone === "amber"
      ? "text-amber"
      : tone === "rust"
        ? "text-rust"
        : "text-ink";

  const iconBg =
    tone === "amber"
      ? "bg-amber-light text-amber"
      : tone === "rust"
        ? "bg-rust-light text-rust"
        : "bg-brass-light/50 text-ink-soft";

  return (
    <div className="px-6 py-6">
      <div
        className={`w-8 h-8 rounded-lg flex items-center justify-center mb-4 ${iconBg}`}
      >
        <Icon size={15} />
      </div>

      <p
        className={`font-serif text-4xl tabular-nums leading-none ${valueColor}`}
      >
        {value}
      </p>

      <p className="text-[11px] font-semibold text-ink-faint mt-2 tracking-wider uppercase">
        {label}
      </p>
    </div>
  );
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [leases, setLeases] = useState<LeaseSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const [statsRes, leasesRes] = await Promise.all([
          fetch(api("/stats")),
          fetch(api("/leases")),
        ]);

        if (!statsRes.ok || !leasesRes.ok) {
          throw new Error("Failed to load dashboard data.");
        }

        setStats(await statsRes.json());
        setLeases(await leasesRes.json());
      } catch (error) {
        console.error("Failed to load dashboard:", error);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-10 py-12">
      {/* Header */}
      <div className="mb-10">
        <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">
          Lease Intelligence
        </p>

        <h1 className="font-serif text-4xl text-ink leading-tight">
          Your lease portfolio, resolved.
        </h1>

        <p className="text-ink-soft mt-3 max-w-xl leading-relaxed">
          ClauseTrail extracts, reconciles, and cites lease terms across your
          original documents and every amendment — so you always know what
          currently governs, and why.
        </p>

        <div className="flex gap-3 mt-6">
          <Link href="/new">
            <Button>
              <Plus
                size={15}
                className="inline mr-1.5 -mt-0.5"
                aria-hidden="true"
              />
              New Lease
            </Button>
          </Link>

          <Link href="/upload">
            <Button variant="ghost">
              <Upload
                size={15}
                className="inline mr-1.5 -mt-0.5"
                aria-hidden="true"
              />
              Upload Document
            </Button>
          </Link>
        </div>
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-4 border border-border rounded-xl bg-surface mb-10 divide-x divide-border-soft shadow-[0_1px_3px_rgba(16,24,32,0.06),0_1px_2px_rgba(16,24,32,0.04)]">
          <StatBlock
            value={stats.active_leases}
            label="Active Leases"
            icon={Building2}
          />

          <StatBlock
            value={stats.documents_processed}
            label="Documents Processed"
            icon={FileCheck2}
          />

          <StatBlock
            value={stats.fields_needing_review}
            label="Fields Need Review"
            icon={AlertTriangle}
            tone={
              stats.fields_needing_review > 0 ? "amber" : undefined
            }
          />

          <StatBlock
            value={stats.recent_conflicts}
            label="Recent Conflicts"
            icon={GitMerge}
            tone={
              stats.recent_conflicts > 0 ? "rust" : undefined
            }
          />
        </div>
      )}

      {/* Recent leases */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-serif text-lg text-ink">
            Recent Leases
          </h2>

          <Link
            href="/leases"
            className="text-sm text-brass hover:underline"
          >
            View all
          </Link>
        </div>

        <Card className="overflow-hidden">
          {loading ? (
            <div className="p-8 text-sm text-ink-soft">
              Loading...
            </div>
          ) : leases.length === 0 ? (
            <EmptyState />
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border-soft text-left">
                  <Th>Property</Th>
                  <Th>Documents</Th>
                  <Th>Status</Th>
                  <Th>Latest document</Th>
                  <Th />
                </tr>
              </thead>

              <tbody>
                {leases.slice(0, 5).map((lease) => (
                  <tr
                    key={lease.id}
                    className="border-b border-border-soft last:border-0 group"
                  >
                    <td className="px-5 py-3">
                      <Link
                        href={`/leases/${lease.id}`}
                        className="text-ink font-medium hover:text-brass transition-colors"
                      >
                        {lease.property_name}
                      </Link>
                    </td>

                    <td className="px-5 py-3 text-ink-soft">
                      {lease.document_count}
                    </td>

                    <td className="px-5 py-3">
                      <StatusBadge status={lease.status} />
                    </td>

                    <td className="px-5 py-3 text-ink-soft">
                      {lease.last_updated ?? "—"}
                    </td>

                    <td className="px-5 py-3 text-right">
                      <Link href={`/leases/${lease.id}`}>
                        <ChevronRight
                          size={16}
                          className="text-ink-soft/40 group-hover:text-brass transition-colors inline"
                          aria-hidden="true"
                        />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}

function Th({ children }: { children?: React.ReactNode }) {
  return (
    <th className="px-5 py-3 text-[11px] font-semibold text-ink-soft/70 tracking-wider uppercase">
      {children}
    </th>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<
    string,
    {
      tone: "neutral" | "confident" | "review" | "conflict";
      label: string;
    }
  > = {
    processing: {
      tone: "neutral",
      label: "Processing",
    },
    resolved: {
      tone: "confident",
      label: "Resolved",
    },
    review: {
      tone: "review",
      label: "Needs Review",
    },
    failed: {
      tone: "conflict",
      label: "Failed",
    },
  };

  const cfg = map[status] ?? map.processing;

  return <Badge tone={cfg.tone}>{cfg.label}</Badge>;
}

function EmptyState() {
  return (
    <div className="px-8 py-16 text-center">
      <p className="text-ink font-medium mb-1">
        No leases yet
      </p>

      <p className="text-sm text-ink-soft mb-5">
        Create your first lease to start extracting and resolving
        terms.
      </p>

      <Link href="/new">
        <Button>
          <Plus
            size={15}
            className="inline mr-1.5 -mt-0.5"
            aria-hidden="true"
          />
          New Lease
        </Button>
      </Link>
    </div>
  );
}