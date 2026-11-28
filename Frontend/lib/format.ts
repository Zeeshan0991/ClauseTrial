const MONTHS = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const MIN_YEAR = 1990;
const MAX_YEAR = 2100;

function show(y: number, m: number, d: number): string | null {
  if (y < MIN_YEAR || y > MAX_YEAR) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** Strict ISO (YYYY-MM-DD). Anything else, or an implausible year, is returned unchanged. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return show(+m[1], +m[2], +m[3]) ?? iso;
}

/** For model-written date strings ("January 1, 2026", "1 Jan 2026", ISO). Unrecognised text is returned unchanged. */
export function formatDateLoose(raw: string | null | undefined): string {
  if (!raw) return "—";
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return formatDate(s);

  let m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(s);
  if (m) {
    const mi = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (mi >= 0) return show(+m[3], mi + 1, +m[2]) ?? raw;
  }
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(s);
  if (m) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0) return show(+m[3], mi + 1, +m[1]) ?? raw;
  }
  return raw;
}

export function formatNumber(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  const num = typeof n === "number" ? n : Number(String(n).replace(/,/g, ""));
  return Number.isFinite(num) ? num.toLocaleString("en-US") : String(n);
}

/** Explicit currency formatting. Call it only for fields known to be money; never guess a currency. */
export function formatMoney(
  value: number | string | null | undefined,
  opts: { currency?: string; cents?: boolean } = {}
): string {
  if (value === null || value === undefined || value === "") return "—";
  const cleaned = typeof value === "number" ? String(value) : value.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return String(value);
  const digits = opts.cents ? 2 : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: opts.currency ?? "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(cleaned));
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatConfidence(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`;
}

export function pluralize(n: number, singular: string, plural = `${singular}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? singular : plural}`;
}