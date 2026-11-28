import type { ReactNode } from "react";
import { AlertCircle, Inbox } from "lucide-react";

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
}: {
  icon?: React.ElementType;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] px-6 py-12 text-center">
      <Icon size={28} className="mb-3 text-[var(--ink-faint)]" />
      <h3 className="font-semibold text-[var(--ink)]">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm text-[var(--ink-soft)]">{description}</p>}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
}: {
  error: string | Error;
  onRetry?: () => void;
}) {
  const message = error instanceof Error ? error.message : error;

  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
      <div className="flex items-center gap-2 font-semibold"><AlertCircle size={18} /> Unable to load data</div>
      <p className="mt-2 text-sm">{message}</p>
      {onRetry && <button type="button" onClick={onRetry} className="mt-3 text-sm font-semibold underline">Try again</button>}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-14 animate-pulse rounded-lg bg-slate-100" />
      ))}
    </div>
  );
}
