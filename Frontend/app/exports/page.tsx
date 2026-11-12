"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Card, Button } from "@/components/ui";
import { api } from "@/lib/api";

type LeaseSummary = { id: number; property_name: string };

export default function ExportsPage() {
  const [leases, setLeases] = useState<LeaseSummary[]>([]);

  useEffect(() => {
    fetch(api("/leases"))
      .then((r) => r.json())
      .then(setLeases);
  }, []);

  return (
    <div className="max-w-3xl mx-auto px-10 py-12">
      <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">Tools</p>
      <h1 className="font-serif text-3xl text-ink mb-1">Exports</h1>
      <p className="text-ink-soft mb-8">Download a resolved lease abstract as a formatted Excel file.</p>

      <Card className="divide-y divide-border-soft">
        {leases.length === 0 ? (
          <div className="px-8 py-16 text-center text-ink-soft">No leases to export yet.</div>
        ) : (
          leases.map((lease) => (
            <div key={lease.id} className="flex items-center justify-between px-5 py-4">
              <span className="text-sm text-ink font-medium">{lease.property_name}</span>
              <a href={api(`/leases/${lease.id}/export`)} target="_blank" rel="noopener noreferrer">
                <Button variant="secondary">
                  <Download size={14} className="inline mr-1.5 -mt-0.5" />
                  Download Excel
                </Button>
              </a>
            </div>
          ))
        )}
      </Card>
    </div>
  );
}