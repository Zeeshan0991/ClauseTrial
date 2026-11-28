import Link from "next/link";
import {
  ReactNode, ComponentProps, InputHTMLAttributes, ButtonHTMLAttributes, SelectHTMLAttributes,
} from "react";
import { Loader2 } from "lucide-react";

export const cn = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border border-border bg-surface shadow-card", className)}>{children}</div>;
}

type Variant = "primary" | "secondary" | "accent" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-white hover:bg-ink-soft shadow-sm",
  secondary: "bg-surface text-ink border border-border-strong hover:bg-surface-raised hover:border-ink/40",
  accent: "bg-brass-ink text-white hover:bg-ink shadow-sm",
  ghost: "bg-transparent text-ink-soft hover:bg-surface-sunken hover:text-ink",
  danger: "bg-rust text-white hover:opacity-90 shadow-sm",
};
const SIZES: Record<Size, string> = { sm: "h-8 px-3 text-xs", md: "h-10 px-4 text-sm" };

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors",
    "active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0",
    VARIANTS[variant], SIZES[size], extra
  );
}

export function Button({
  variant = "primary", size = "md", loading = false, className, children, disabled, type = "button", ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button {...props} type={type} disabled={disabled || loading} className={buttonClass(variant, size, className)}>
      {loading && <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden />}
      {children}
    </button>
  );
}

/** A link styled as a button. Use instead of <Link><Button/></Link>, which nests two interactive elements. */
export function ButtonLink({
  href, variant = "primary", size = "md", className, children, ...props
}: Omit<ComponentProps<typeof Link>, "className"> & { variant?: Variant; size?: Size; className?: string }) {
  return (
    <Link href={href} {...props} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

const CONTROL =
  "h-10 w-full rounded-lg border bg-surface px-3.5 text-sm text-ink transition-colors " +
  "focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/40 " +
  "disabled:bg-surface-sunken disabled:text-ink-disabled";

export function Input({
  invalid, className, ...props
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      {...props}
      className={cn(CONTROL, "placeholder:text-ink-faint", invalid ? "border-rust" : "border-border-strong", className)}
    />
  );
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(CONTROL, "border-border-strong", className)} />;
}

export function Badge({
  children, tone = "neutral",
}: { children: ReactNode; tone?: "neutral" | "confident" | "review" | "conflict" | "processing" }) {
  const styles = {
    neutral: "bg-surface-sunken text-ink-soft border-border-soft",
    confident: "bg-forest-light text-forest border-forest/15",
    review: "bg-amber-light text-amber-ink border-amber/20",
    conflict: "bg-rust-light text-rust border-rust/20",
    processing: "bg-brass-light text-brass-ink border-brass/20",
  };
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium", styles[tone])}>
      {children}
    </span>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("text-eyebrow font-semibold uppercase tracking-eyebrow text-brass-ink", className)}>{children}</p>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="mb-2 text-eyebrow font-semibold uppercase tracking-eyebrow text-ink-faint">{children}</p>;
}

export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  );
}
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th scope="col" className={cn("whitespace-nowrap bg-surface-sunken/60 px-5 py-3 text-eyebrow font-semibold uppercase tracking-eyebrow text-ink-faint", className)}>
      {children}
    </th>
  );
}
export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn("px-5 py-3.5 align-middle", className)}>{children}</td>;
}