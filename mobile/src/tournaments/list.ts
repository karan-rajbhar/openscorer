import type { TournamentRow } from "../data/tournament";
import { isTournamentOver } from "~/app/tournaments/rules";
import { todayLocalDateInput } from "~/lib/local-datetime";

/** The list of tournaments, in three parts. No phone code: tested in `src/lib/app-tournaments`. */

export type When = "Now" | "Coming" | "Past";

export function whenOf(t: Pick<TournamentRow, "status" | "start_date" | "end_date">, now = new Date()): When {
  const today = todayLocalDateInput(now);
  if (isTournamentOver(t.status) || (t.end_date && t.end_date.slice(0, 10) < today)) return "Past";
  // Under way before its day, or without one: the organiser said so.
  if (t.status === "ongoing") return "Now";
  return t.start_date && t.start_date.slice(0, 10) <= today ? "Now" : "Coming";
}

const day = (t: TournamentRow) => t.start_date ?? "9999";

/** Now and Past: the latest first. Coming: the nearest first, those without a day last. */
export function inParts(rows: readonly TournamentRow[], now = new Date()): { title: When; data: TournamentRow[] }[] {
  const of = (when: When) => rows.filter((t) => whenOf(t, now) === when);
  const latest = (a: TournamentRow, b: TournamentRow) => (b.start_date ?? "").localeCompare(a.start_date ?? "");
  return [
    { title: "Now" as const, data: of("Now").sort(latest) },
    { title: "Coming" as const, data: of("Coming").sort((a, b) => day(a).localeCompare(day(b))) },
    { title: "Past" as const, data: of("Past").sort(latest) },
  ].filter((part) => part.data.length > 0);
}
