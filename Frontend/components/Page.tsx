import type { ReactNode } from "react";

export function Page({ children }: { children: ReactNode }) {
  return <main className="mx-auto w-full max-w-7xl px-5 py-8 sm:px-8">{children}</main>;
}

type PageHeaderProps = {
  title: string;
  description?: string;
  eyebrow?: string;
  action?: ReactNode;
};

export function PageHeader({ title, description, eyebrow, action }: PageHeaderProps) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-[var(--ink-soft)]">{eyebrow}</p>}
        <h1 className="text-3xl font-semibold tracking-tight text-[var(--ink)]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm text-[var(--ink-soft)]">{description}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}
