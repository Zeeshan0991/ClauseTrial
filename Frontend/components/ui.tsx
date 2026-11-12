
import {
  ReactNode,
  InputHTMLAttributes,
  ButtonHTMLAttributes,
  SelectHTMLAttributes,
} from "react";

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-surface border border-border rounded-xl shadow-[0_1px_3px_rgba(16,24,32,0.06),0_1px_2px_rgba(16,24,32,0.04)] ${className}`}
    >
      {children}
    </div>
  );
}

type ButtonVariant = "primary" | "secondary" | "accent" | "ghost";

export function Button({
  children,
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
}) {
  const styles: Record<ButtonVariant, string> = {
    primary: "bg-ink text-white hover:bg-ink/90 shadow-sm",

    secondary:
      "bg-white text-ink border border-border hover:border-ink/30 hover:bg-surface-raised",

    accent: "bg-brass text-white hover:bg-brass/90 shadow-sm",

    ghost:
      "bg-transparent text-ink-soft hover:text-ink hover:bg-surface-raised",
  };

  return (
    <button
      {...props}
      type={type}
      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/50 focus-visible:ring-offset-2 disabled:opacity-40 disabled:cursor-not-allowed ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Input({
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full px-3.5 py-2.5 rounded-lg border border-border bg-surface text-sm text-ink placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-brass/40 focus:border-brass disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    />
  );
}

export function Select({
  className = "",
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`w-full px-3.5 py-2.5 rounded-lg border border-border bg-surface text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brass/40 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    />
  );
}

type BadgeTone = "neutral" | "confident" | "review" | "conflict";

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  const styles: Record<BadgeTone, string> = {
    neutral:
      "bg-surface-raised text-ink-soft border border-border-soft",

    confident: "bg-forest-light text-forest",

    review: "bg-amber-light text-amber",

    conflict: "bg-rust-light text-rust",
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function SectionLabel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={`text-xs font-medium text-ink-soft uppercase tracking-wide mb-2 ${className}`}
    >
      {children}
    </p>
  );
}
