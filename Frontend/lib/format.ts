
export function formatDate(
  iso: string | null | undefined
): string {
  if (!iso) return "—";

  // Interpret date-only values in local time to avoid
  // the UTC-to-local day shift.
  const d = new Date(iso + "T00:00:00");

  return isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}
