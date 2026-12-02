// The time ranges offered by the range pickers, with the phrase each chart's
// one-sentence summary uses for it (chart-theme.md, Accessibility).

export const RANGES: { value: string; label: string; period: string }[] = [
  { value: "15m", label: "Last 15 minutes", period: "over the last 15 minutes" },
  { value: "1h", label: "Last 1 hour", period: "over the last hour" },
  { value: "6h", label: "Last 6 hours", period: "over the last 6 hours" },
  { value: "24h", label: "Last 24 hours", period: "over the last 24 hours" },
  { value: "168h", label: "Last 7 days", period: "over the last 7 days" },
  { value: "", label: "All time", period: "in all stored logs" },
];

export function rangePeriod(range: string): string {
  return RANGES.find((r) => r.value === range)?.period ?? "in this range";
}
