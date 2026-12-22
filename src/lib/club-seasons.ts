/**
 * Which of a club's seasons a match or tournament belongs to. It says so
 * itself (`season_id`, a tournament's matches take the tournament's), or
 * its date falls in one: a club match made on its own is given none, and
 * was missing from every season while it counted under "All seasons".
 */

export interface SeasonSpan {
  id: string;
  /** "2026-04-01", both days included; either may be open. */
  start_date?: string | null;
  end_date?: string | null;
}

/** The filter's choice for what belongs to no season. */
export const NO_SEASON = "none";

/** The day of a stored date or time, on this device's calendar. */
function dayOf(value: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The season's id, or {@link NO_SEASON}. */
export function clubSeasonOf(
  item: { season_id?: string | null; date?: string | null },
  seasons: readonly SeasonSpan[],
): string {
  if (item.season_id && seasons.some((s) => s.id === item.season_id)) {
    return item.season_id;
  }
  const day = item.date ? dayOf(item.date) : null;
  if (!day) return NO_SEASON;
  const holds = seasons.find((s) => {
    const start = s.start_date?.slice(0, 10);
    const end = s.end_date?.slice(0, 10);
    // A season without dates holds only what names it.
    if (!start && !end) return false;
    return (!start || start <= day) && (!end || day <= end);
  });
  return holds?.id ?? NO_SEASON;
}
