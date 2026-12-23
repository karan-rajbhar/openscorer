import type { TournamentRow } from "../data/tournament";
import { isTournamentOver } from "~/app/tournaments/rules";
import { todayLocalDateInput } from "~/lib/local-datetime";
import { textHas } from "~/lib/utils";

/** The list of tournaments, in its parts. No phone code: tested in `src/lib/app-tournaments`. */

export type When = "Now" | "Coming" | "Past";

/** Longer than a season. Nobody gave it a last day, nobody closed it: it is over. */
const FORGOTTEN_DAYS = 180;

export function whenOf(t: Pick<TournamentRow, "status" | "start_date" | "end_date">, now = new Date()): When {
  const today = todayLocalDateInput(now);
  const longAgo = todayLocalDateInput(new Date(now.getFullYear(), now.getMonth(), now.getDate() - FORGOTTEN_DAYS));
  if (isTournamentOver(t.status) || (t.end_date ? t.end_date.slice(0, 10) < today : t.start_date && t.start_date.slice(0, 10) < longAgo)) return "Past";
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

/** One's own that are listed before one asks for all of them. */
const OWN_FIRST = 5;

export interface Part {
  title: "Mine" | When;
  data: TournamentRow[];
  /** More of them than are listed. */
  more?: number;
}

/**
 * What the list shows: one's own on top, then the others by when they are,
 * each once. `q`: only those with these letters in the name or ground, and
 * what the server `found` for them.
 */
export function listOf({ all, mine, found, q, open }: { all: TournamentRow[]; mine: TournamentRow[]; found: TournamentRow[]; q: string; open: boolean }, now = new Date()): Part[] {
  const has = (t: TournamentRow) => !q || [t.name, t.venue].some((v) => textHas(v, q.toLowerCase()));
  const own = inParts(mine.filter(has), now).flatMap((p) => p.data);
  const top = open ? own : own.slice(0, OWN_FIRST);
  const listed = new Set(top.map((t) => t.id));
  const others = new Map([...all.filter(has), ...found].filter((t) => !listed.has(t.id)).map((t) => [t.id, t]));
  return [...(top.length ? [{ title: "Mine" as const, data: top, more: own.length - top.length }] : []), ...inParts([...others.values()], now)];
}
