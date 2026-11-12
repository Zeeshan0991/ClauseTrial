
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Upload, FileText, X, Loader2 } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { api } from "@/lib/api";

type PendingFile = {
  file: File;
  documentType: string;
  effectiveDate: string;
  status: "ready" | "uploading" | "done" | "error";
};

const MIN_DATE = "1990-01-01";

export default function DocumentUploader({
  leaseId,
  defaultType = "amendment",
}: {
  leaseId: number;
  defaultType?: string;
}) {
  const router = useRouter();
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addFiles(list: FileList | null) {
    if (!list) return;

    const next: PendingFile[] = Array.from(list)
      .filter((f) => f.type === "application/pdf")
      .map((file) => ({
        file,
        documentType: defaultType,
        effectiveDate: "",
        status: "ready",
      }));

    setFiles((prev) => [...prev, ...next]);
  }

  function updateFile(i: number, patch: Partial<PendingFile>) {
    setFiles((prev) =>
      prev.map((f, idx) => (idx === i ? { ...f, ...patch } : f))
    );
  }

  const canSubmit =
    files.length > 0 && files.every((f) => f.effectiveDate >= MIN_DATE);

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);

    let failed = false;
    let replacementCancelled = false;

    for (let i = 0; i < files.length; i++) {
      if (files[i].status === "done") continue;

      updateFile(i, { status: "uploading" });

      const form = new FormData();

      form.append("document_type", files[i].documentType);
      form.append("effective_date", files[i].effectiveDate);
      form.append("file", files[i].file);

      try {
        let res = await fetch(api(`/leases/${leaseId}/documents`), {
          method: "POST",
          body: form,
        });

        // A second original requires explicit confirmation.
        if (res.status === 409) {
          const data = await res.json();

          if (data.detail?.confirmation_required) {
            const existing = data.detail.existing_originals
              ?.map(
                (doc: {
                  filename: string;
                  status: string;
                  effective_date: string | null;
                }) => `• ${doc.filename} (${doc.status})`
              )
              .join("\n");

            const confirmed = window.confirm(
              `${data.detail.message}\n\n` +
                `Existing original documents:\n${
                  existing || "Existing original found"
                }\n\n` +
                `Confirming will make this upload the new active baseline. ` +
                `The previous original and its amendments will remain in history.`
            );

            if (!confirmed) {
              failed = true;
              replacementCancelled = true;

              updateFile(i, { status: "error" });

              setError(
                "Replacement was cancelled. The existing lease was not changed."
              );

              continue;
            }

            // Retry with explicit replacement confirmation.
            form.append("replace_original", "true");

            res = await fetch(api(`/leases/${leaseId}/documents`), {
              method: "POST",
              body: form,
            });
          }
        }

        if (!res.ok) {
          const data = await res.json().catch(() => null);

          throw new Error(
            data?.detail?.message ||
              data?.detail ||
              "Document upload failed."
          );
        }

        updateFile(i, { status: "done" });
      } catch (err) {
        failed = true;

        updateFile(i, { status: "error" });

        console.error(
          `Upload failed for ${files[i].file.name}:`,
          err
        );
      }
    }

    setSubmitting(false);

    if (failed) {
      if (!replacementCancelled) {
        setError(
          "Some documents were not uploaded. Successfully uploaded documents have been preserved. You can retry the failed documents."
        );
      }
    } else {
      router.push(`/leases/${leaseId}`);
    }
  }

  return (
    <div>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          addFiles(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-lg py-10 cursor-pointer transition-colors ${
          dragActive
            ? "border-brass bg-brass-light/40"
            : "border-border hover:border-brass/50"
        }`}
      >
        <Upload size={22} className="text-ink-soft" />

        <span className="text-sm text-ink">
          Drag & drop PDFs here, or{" "}
          <span className="text-brass font-medium">browse files</span>
        </span>

        <input
          type="file"
          accept="application/pdf"
          multiple
          className="hidden"
          onChange={(e) => addFiles(e.target.files)}
        />
      </label>

      {files.length > 0 && (
        <div className="mt-4 space-y-3">
          {files.map((f, i) => (
            <div
              key={i}
              className="border border-border-soft rounded-lg p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText
                    size={16}
                    className="text-ink-soft shrink-0"
                  />

                  <div className="min-w-0">
                    <p className="text-sm text-ink font-medium truncate">
                      {f.file.name}
                    </p>

                    <p className="text-xs text-ink-soft">
                      {(f.file.size / 1024 / 1024).toFixed(1)} MB ·{" "}
                      {f.status === "ready" && "Ready"}
                      {f.status === "uploading" && "Uploading..."}
                      {f.status === "done" && "Uploaded"}
                      {f.status === "error" && "Failed"}
                    </p>
                  </div>
                </div>

                {f.status === "uploading" ? (
                  <Loader2
                    size={16}
                    className="text-brass animate-spin shrink-0"
                  />
                ) : f.status !== "done" ? (
                  <button
                    onClick={() =>
                      setFiles((p) => p.filter((_, idx) => idx !== i))
                    }
                    className="text-ink-soft/50 hover:text-rust shrink-0"
                  >
                    <X size={16} />
                  </button>
                ) : null}
              </div>

              {(f.status === "ready" || f.status === "error") && (
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <Select
                    value={f.documentType}
                    onChange={(e) =>
                      updateFile(i, { documentType: e.target.value })
                    }
                  >
                    <option value="amendment">Amendment</option>
                    <option value="original">Original Lease</option>
                  </Select>

                  <Input
                    type="date"
                    min={MIN_DATE}
                    value={f.effectiveDate}
                    onChange={(e) =>
                      updateFile(i, { effectiveDate: e.target.value })
                    }
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-rust text-sm mt-3">{error}</p>}

      <Button
        className="w-full mt-5"
        disabled={!canSubmit || submitting}
        onClick={handleSubmit}
      >
        {submitting ? "Uploading..." : "Add Documents to Lease"}
      </Button>
    </div>
  );
}
