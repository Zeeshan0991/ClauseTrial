"use client";

import { Card, SectionLabel } from "@/components/ui";

export default function SettingsPage() {
  return (
    <div className="max-w-2xl mx-auto px-10 py-12">
      <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">
        Settings
      </p>
      <h1 className="font-serif text-3xl text-ink mb-8">Workspace</h1>

      <div className="space-y-6">
        <div>
          <SectionLabel>Workspace</SectionLabel>
          <Card className="divide-y divide-border-soft">
            <Row label="Name" value="Zeeshan's Workspace" />
            <Row label="Plan" value="Local / Development" />
          </Card>
        </div>

        <div>
          <SectionLabel>Extraction</SectionLabel>
          <Card className="divide-y divide-border-soft">
            <Row label="Extraction model" value="meta-llama/llama-3.3-70b-instruct:free (OpenRouter)" />
            <Row label="Confidence threshold" value="70%" />
            <Row label="OCR engine" value="Tesseract (local)" />
          </Card>
        </div>

        <div>
          <SectionLabel>About</SectionLabel>
          <Card className="p-5">
            <p className="text-sm text-ink-soft leading-relaxed">
              ClauseTrial extracts, reconciles, and cites commercial lease terms across
              original documents and amendments. Every resolved field traces back to the
              document — and where applicable, the AI reasoning — that produced it.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-5 py-3.5">
      <span className="text-sm text-ink-soft">{label}</span>
      <span className="text-sm text-ink font-medium">{value}</span>
    </div>
  );
}