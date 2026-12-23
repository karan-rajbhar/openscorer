/** "just now", "1 min ago", "12 min ago", then the time: "at 14:05". */
export function updatedAgo(iso: string, now: number): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  const mins = Math.floor(Math.max(0, now - at) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  return `at ${new Date(at).toLocaleTimeString("en-GB", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}
