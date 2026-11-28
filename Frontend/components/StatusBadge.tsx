type StatusBadgeProps = {
  kind: "lease" | "document";
  status: string;
};

const STYLES: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  processed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  processing: "bg-blue-50 text-blue-700 ring-blue-200",
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  failed: "bg-red-50 text-red-700 ring-red-200",
  archived: "bg-slate-100 text-slate-600 ring-slate-200",
  draft: "bg-slate-100 text-slate-600 ring-slate-200",
  review: "bg-amber-50 text-amber-700 ring-amber-200",
};

export function StatusBadge({ kind, status }: StatusBadgeProps) {
  const normalized = (status || "unknown").toLowerCase().replaceAll(" ", "_");
  const label = (status || "Unknown").replaceAll("_", " ");
  const style = STYLES[normalized] ?? "bg-slate-100 text-slate-600 ring-slate-200";

  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${style}`} data-kind={kind}>
      {label}
    </span>
  );
}
