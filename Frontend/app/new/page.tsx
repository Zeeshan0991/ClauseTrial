"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Upload, FileText, X, Loader2 } from "lucide-react";
import { Card, Button, Input, Select, SectionLabel } from "@/components/ui";

type PendingFile = {
  file: File;
  documentType: string;
  effectiveDate: string;
  status: "ready" | "uploading" | "done" | "error";
};

import { api } from "@/lib/api";
export default function NewLease() {
  const router = useRouter();
  const [propertyName, setPropertyName] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function addFiles(fileList: FileList | null) {
    if (!fileList) return;
    const newFiles: PendingFile[] = Array.from(fileList)
      .filter((f) => f.type === "application/pdf")
      .map((file) => ({
        file,
        documentType: "original",
        effectiveDate: "",
        status: "ready",
      }));
    setFiles((prev) => [...prev, ...newFiles]);
  }

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    addFiles(e.dataTransfer.files);
  }, []);

  function updateFile(index: number, patch: Partial<PendingFile>) {
    setFiles((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  const canSubmit =
    propertyName.trim().length > 0 &&
    files.length > 0 &&
    files.every((f) => f.effectiveDate);

  async function handleSubmit() {
    setSubmitting(true);

    const leaseForm = new FormData();
    leaseForm.append("property_name", propertyName);
    if (tenantName) leaseForm.append("tenant_name", tenantName);

    const leaseRes = await fetch(api("/leases"), {
      method: "POST",
      body: leaseForm,
    });
    const lease = await leaseRes.json();

    for (let i = 0; i < files.length; i++) {
      updateFile(i, { status: "uploading" });
      const docForm = new FormData();
      docForm.append("document_type", files[i].documentType);
      docForm.append("effective_date", files[i].effectiveDate);
      docForm.append("file", files[i].file);

      try {
        const res = await fetch(api(`/leases/${lease.id}/documents`), {
          method: "POST",
          body: docForm,
        });
        updateFile(i, { status: res.ok ? "done" : "error" });
      } catch {
        updateFile(i, { status: "error" });
      }
    }

    router.push(`/leases/${lease.id}`);
  }

  return (
    <div className="max-w-2xl mx-auto px-10 py-12">
      <div className="mb-8">
        <p className="text-[11px] font-semibold text-brass tracking-wider uppercase mb-2">
          New Lease
        </p>
        <h1 className="font-serif text-3xl text-ink">
          Create a workspace for a property and its lease documents.
        </h1>
      </div>

      <Card className="p-8 space-y-6">
        <div>
          <SectionLabel>Property</SectionLabel>
          <Input
            placeholder="Property name / address"
            value={propertyName}
            onChange={(e) => setPropertyName(e.target.value)}
          />
        </div>

        <div>
          <SectionLabel>Tenant (optional)</SectionLabel>
          <Input
            placeholder="Tenant name"
            value={tenantName}
            onChange={(e) => setTenantName(e.target.value)}
          />
        </div>

        <div>
          <SectionLabel>Documents</SectionLabel>

          <label
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-lg py-10 cursor-pointer transition-colors ${
              dragActive ? "border-brass bg-brass-light/40" : "border-border hover:border-brass/50"
            }`}
          >
            <Upload size={22} className="text-ink-soft" />
            <span className="text-sm text-ink">
              Drag & drop lease documents here, or{" "}
              <span className="text-brass font-medium">browse files</span>
            </span>
            <span className="text-xs text-ink-soft/70">
              Supported: PDF · Lease · Amendments · Exhibits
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
                <div key={i} className="border border-border-soft rounded-lg p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText size={16} className="text-ink-soft shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm text-ink font-medium truncate">{f.file.name}</p>
                        <p className="text-xs text-ink-soft">
                          {(f.file.size / 1024 / 1024).toFixed(1)} MB ·{" "}
                          {f.status === "ready" && "Ready to process"}
                          {f.status === "uploading" && "Processing..."}
                          {f.status === "done" && "Uploaded"}
                          {f.status === "error" && "Failed"}
                        </p>
                      </div>
                    </div>
                    {f.status === "ready" && (
                      <button onClick={() => removeFile(i)} className="text-ink-soft/50 hover:text-rust shrink-0">
                        <X size={16} />
                      </button>
                    )}
                    {f.status === "uploading" && (
                      <Loader2 size={16} className="text-brass animate-spin shrink-0" />
                    )}
                  </div>

                  {f.status === "ready" && (
                    <div className="grid grid-cols-2 gap-2 mt-3">
                      <Select
                        value={f.documentType}
                        onChange={(e) => updateFile(i, { documentType: e.target.value })}
                      >
                        <option value="original">Original Lease</option>
                        <option value="amendment">Amendment</option>
                      </Select>
                      <Input
                        type="date"
                        value={f.effectiveDate}
                        onChange={(e) => updateFile(i, { effectiveDate: e.target.value })}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <Button className="w-full" disabled={!canSubmit || submitting} onClick={handleSubmit}>
          {submitting ? "Creating lease & processing documents..." : "Create Lease & Process Documents"}
        </Button>
      </Card>
    </div>
  );
}