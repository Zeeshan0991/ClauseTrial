"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ChevronRight } from "lucide-react";
import { Card, Button, Badge } from "@/components/ui";
import { api } from "@/lib/api";

type LeaseSummary = {
  id: number;
  property_name: string;
  document_count: number;
  status: string;
  last_updated: string | null;
};

export default function LeasesPage() {
  const [leases, setLeases] = useState<LeaseSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(api("/leases"))
      .then((r) => {
        if (!r.ok) {
          throw new Error("Failed to load leases.");
        }
        return r.json();
      })
      .then((data) => {
        setLeases(data);
      })
      .catch((error) => {
        console.error("Failed to load leases:", error);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-10 py-12">
      <div className="flex items-center justify-between mb-8">
        <div>
          <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">
            Portfolio
          </p>
          <h1 className="font-serif text-3xl text-ink">
            All Leases
          </h1>
        </div>

        <Link href="/new">
          <Button>
            <Plus
              size={15}
              className="inline mr-1.5 -mt-0.5"
            />
            New Lease
          </Button>
        </Link>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-ink-soft">
            Loading...
          </div>
        ) : leases.length === 0 ? (
          <div className="px-8 py-16 text-center">
            <p className="text-ink font-medium mb-1">
              No leases yet
            </p>
            <Link
              href="/new"
              className="text-sm text-brass hover:underline"
            >
              Create your first lease
            </Link>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border-soft text-left">
                <th className="px-5 py-3 text-[11px] font-semibold text-ink-faint tracking-wider uppercase">
                  Property
                </th>
                <th className="px-5 py-3 text-[11px] font-semibold text-ink-faint tracking-wider uppercase">
                  Documents
                </th>
                <th className="px-5 py-3 text-[11px] font-semibold text-ink-faint tracking-wider uppercase">
                  Status
                </th>
                <th className="px-5 py-3 text-[11px] font-semibold text-ink-faint tracking-wider uppercase">
                  Latest document
                </th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              {leases.map((lease) => (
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
                    <Badge
                      tone={
                        lease.status === "resolved"
                          ? "confident"
                          : lease.status === "review"
                            ? "review"
                            : lease.status === "failed"
                              ? "conflict"
                              : "neutral"
                      }
                    >
                      {lease.status}
                    </Badge>
                  </td>

                  <td className="px-5 py-3 text-ink-soft">
                    {lease.last_updated ?? "—"}
                  </td>

                  <td className="px-5 py-3 text-right">
                    <Link href={`/leases/${lease.id}`}>
                      <ChevronRight
                        size={16}
                        className="text-ink-soft/40 group-hover:text-brass transition-colors inline"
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
  );
}