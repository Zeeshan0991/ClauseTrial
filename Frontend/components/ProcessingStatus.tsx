"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Circle } from "lucide-react";
import { api } from "@/lib/api";

const STEPS = [
  { key: "uploaded", label: "Document uploaded" },
  { key: "extracting_text", label: "Extracting document text" },
  { key: "extracting_fields", label: "Extracting lease fields" },
  { key: "embedding", label: "Generating embeddings" },
  {
    key: "resolving",
    label: "Resolving against existing documents",
  },
  { key: "completed", label: "Abstract ready" },
];

export default function ProcessingStatus({
  documentId,
}: {
  documentId: number;
}) {
  const [status, setStatus] = useState("uploaded");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchStatus = async () => {
      try {
        const res = await fetch(
          api(`/documents/${documentId}/status`),
          { cache: "no-store" }
        );

        if (!res.ok) {
          throw new Error(`Status request failed (${res.status})`);
        }

        const data = await res.json();

        if (cancelled) return;

        setStatus(data.status);
        setError(null);
      } catch {
        if (!cancelled) {
          setError("Unable to refresh processing status. Retrying...");
        }
      }
    };

    // Fetch immediately rather than waiting for the first interval.
    void fetchStatus();

    if (status === "completed" || status === "failed") {
      return () => {
        cancelled = true;
      };
    }

    const interval = setInterval(() => {
      void fetchStatus();
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [documentId, status]);

  const currentIndex = STEPS.findIndex(
    (step) => step.key === status
  );

  const isCompleted = status === "completed";
  const isFailed = status === "failed";

  return (
    <div className="space-y-1.5">
      {STEPS.map((step, index) => {
        const isDone =
          isCompleted ||
          (currentIndex !== -1 && index < currentIndex);

        const isActive =
          !isCompleted &&
          !isFailed &&
          index === currentIndex;

        return (
          <div
            key={step.key}
            className="flex items-center gap-2 text-xs"
          >
            {isFailed && index === currentIndex ? (
              <Circle
                size={13}
                className="shrink-0 text-rust"
              />
            ) : isDone ? (
              <Check
                size={13}
                className="shrink-0 text-forest"
              />
            ) : isActive ? (
              <Loader2
                size={13}
                className="shrink-0 animate-spin text-brass"
              />
            ) : (
              <Circle
                size={13}
                className="shrink-0 text-ink-soft/30"
              />
            )}

            <span
              className={
                isDone || isActive
                  ? "text-ink"
                  : "text-ink-soft/50"
              }
            >
              {step.label}
            </span>
          </div>
        );
      })}

      {isFailed && (
        <p className="pt-1 text-xs text-rust">
          Document processing failed. Please try again.
        </p>
      )}

      {error && !isCompleted && !isFailed && (
        <p className="pt-1 text-xs text-ink-soft">
          {error}
        </p>
      )}
    </div>
  );
}
