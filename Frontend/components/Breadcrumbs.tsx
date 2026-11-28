"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  leases: "Leases",
  review: "Review",
  documents: "Documents",
  upload: "Upload",
  settings: "Settings",
  exports: "Exports",
  new: "New lease",
};

export function Breadcrumbs() {
  const pathname = usePathname();
  const parts = pathname.split("/").filter(Boolean);

  if (!parts.length) return null;

  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-soft)]">
      <Link href="/dashboard" className="hover:text-[var(--ink)]">Home</Link>
      {parts.map((part, index) => {
        const href = "/" + parts.slice(0, index + 1).join("/");
        const label = LABELS[part] ?? ( /^\d+$/.test(part) ? `Lease ${part}` : part );
        const current = index === parts.length - 1;

        return (
          <span key={href} className="flex items-center gap-2">
            <span aria-hidden="true">/</span>
            {current ? (
              <span className="font-medium text-[var(--ink)]">{label}</span>
            ) : (
              <Link href={href} className="hover:text-[var(--ink)]">{label}</Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
