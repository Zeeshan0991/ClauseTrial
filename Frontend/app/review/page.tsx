"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, Badge } from "@/components/ui";
import { api } from "@/lib/api";

type QueueItem = {
  lease_id: number;
  property_name: string;
  field_name: string;
  value: string | number | null;
  confidence: number | null;
  source_document: string | null;
  conflict_with: string | null;
  ai_justification: string | null;
};

export default function ReviewQueuePage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(api("/review-queue"))
      .then((r) => r.json())
      .then((data) => {
        setItems(data);
        setLoading(false);
      });
  }, []);

  return (
    <div className="max-w-3xl mx-auto px-10 py-12">
      <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">
        Review Queue
      </p>
      <h1 className="font-serif text-3xl text-ink mb-1">
        {loading ? "Loading..." : `${items.length} field${items.length === 1 ? "" : "s"} require attention`}
      </h1>
      <p className="text-ink-soft mb-10">
        Fields flagged for low confidence, conflicting amendments, or AI-reasoned resolutions.
      </p>

      <div className="space-y-3">
        {items.map((item, i) => (
          <Card key={i} className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <Link href={`/leases/${item.lease_id}`} className="text-xs text-brass hover:underline">
                  {item.property_name}
                </Link>
                <p className="text-base text-ink font-medium capitalize mt-0.5">
                  {item.field_name.replaceAll("_", " ")}
                </p>
                <p className="text-sm text-ink-soft mt-0.5">{item.value ?? "—"}</p>
              </div>
              <Badge tone={item.conflict_with || item.ai_justification ? "conflict" : "review"}>
                {item.conflict_with || item.ai_justification ? "Conflict" : "Needs Review"}
              </Badge>
            </div>

            {item.ai_justification ? (
              <p className="text-xs text-ink-soft mt-3 bg-brass-light/40 rounded px-3 py-2">
                <span className="font-medium text-brass">Why review? </span>
                {item.ai_justification}
              </p>
            ) : (
              <p className="text-xs text-ink-soft mt-3">
                Source: {item.source_document ?? "—"}
                {item.confidence !== null && ` · Confidence: ${Math.round(item.confidence * 100)}%`}
              </p>
            )}

            <Link
              href={`/leases/${item.lease_id}/review`}
              className="inline-block mt-3 text-sm text-brass hover:underline"
            >
              Review →
            </Link>
          </Card>
        ))}

        {!loading && items.length === 0 && (
          <Card className="p-10 text-center">
            <p className="text-ink font-medium">Nothing needs review right now.</p>
            <p className="text-sm text-ink-soft mt-1">New uploads will appear here if flagged.</p>
          </Card>
        )}
      </div>
    </div>
  );
}