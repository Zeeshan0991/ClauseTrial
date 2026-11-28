"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";

type DeleteActionProps = {
  path: string;
  label?: string;
  title?: string;
  description?: string;
  successTitle?: string;
  compact?: boolean;
  onDeleted?: () => void;
};

export function DeleteAction({
  path,
  label = "Delete",
  title = "Delete this item?",
  description = "This action cannot be undone.",
  successTitle = "Item deleted.",
  compact = false,
  onDeleted,
}: DeleteActionProps) {
  const [busy, setBusy] = useState(false);

  async function handleDelete() {
    if (busy || !window.confirm(`${title}\n\n${description}`)) return;

    setBusy(true);
    try {
      await apiFetch(path, { method: "DELETE" });
      onDeleted?.();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Unable to delete this item.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={busy}
      title={label}
      className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Trash2 size={15} />
      {!compact && (busy ? "Deleting…" : label)}
      {compact && <span className="sr-only">{busy ? "Deleting…" : label}</span>}
    </button>
  );
}
