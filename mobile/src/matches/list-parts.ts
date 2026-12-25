import { latestFirst } from "~/lib/match-groups";
import type { Match } from "~/lib/match-types";
import { textHas } from "~/lib/utils";
import { isLive } from "./match-words";
import { byDay, ROWS_AT_ONCE } from "./row-words";

/** What stands where in the Matches tab. No phone code: tested with the site. */

/** In the words of `/matches?status=`. */
export type Tab = "all" | "mine" | "live" | "scheduled" | "completed";

/** What is on, what comes, and what is over. */
export type Of = "live" | "next" | "over";

/** Below a list: there is more, it is being read, that failed, or that was the last. */
export type Foot = "more" | "busy" | "failed" | "end";

export interface Listed {
  state: "ready" | "loading" | "failed" | "missing";
  matches: Match[];
  foot?: Foot;
}

/** Drawn one by one, as they come into sight. */
export type Part = { key: string } & (
  | { kind: "card"; match: Match }
  | { kind: "title"; title: string; all: boolean }
  | { kind: "rows"; matches: Match[]; heading: boolean }
  | { kind: "wait" }
  | { kind: "failed"; of: Of }
  | { kind: "foot"; of: Of; foot: Foot }
);

/** Next ones in sight above the results: a season's fixtures would push those far down. */
const NEXT_SHOWN = 5;

/** Planned for a day that is over, and never started: somebody has to start, move or cancel it. */
export const isOverdue = ({ status, scheduled_at: at }: Match, now: Date): boolean =>
  status === "scheduled" && Boolean(at) && new Date(at!) < new Date(now.getFullYear(), now.getMonth(), now.getDate());

/** Rows, as many at once as are drawn at once; under a `heading`, those of one day. */
export const inRows = (matches: Match[], heading: boolean): Part[] =>
  Array.from({ length: Math.ceil(matches.length / ROWS_AT_ONCE) }, (_, i) => {
    const some = matches.slice(i * ROWS_AT_ONCE, (i + 1) * ROWS_AT_ONCE);
    return { key: some[0]!.id, kind: "rows" as const, heading: heading && i === 0, matches: some };
  });

const rowsOf = (matches: readonly Match[], now: Date) => byDay(matches, now).flatMap((d) => inRows(d.matches, true));

/**
 * A tab, made of one list or of several under their titles. Nothing while the
 * upper ones are read (what comes last would push away what is there), and
 * nothing when none of them came: the page says which.
 */
export function partsOf(tab: Tab, { live, next, over }: Partial<Record<Of, Listed>>, everyNext: boolean, now = new Date()): Part[] {
  const lists = [live, next, over].filter((l) => l !== undefined);
  if ([live, next].some((l) => l?.state === "loading") || lists.every((l) => l.state !== "ready")) return [];
  const parts: Part[] = [];
  const title = (words: string, all = false) => { if (lists.length > 1) parts.push({ key: words, kind: "title", title: words, all }); };
  const foot = (of: Of, { foot: is }: Listed) => { if (is) parts.push({ key: `foot ${of}`, kind: "foot", of, foot: is }); };
  const failed = (of: Of, list?: Listed) => { if (list?.state === "failed") parts.push({ key: `failed ${of}`, kind: "failed", of }); };

  failed("live", live);
  parts.push(...(live?.matches ?? []).map((match) => ({ key: match.id, kind: "card" as const, match })));

  failed("next", next);
  if (next) {
    // Of everybody's they are no news; of one's own they are something to do.
    const late = tab === "scheduled" ? [] : next.matches.filter((m) => isOverdue(m, now));
    const coming = next.matches.filter((m) => !late.includes(m));
    const short = tab !== "scheduled" && !everyNext && coming.length > NEXT_SHOWN;
    if (coming.length) title("Next", short);
    parts.push(...rowsOf(short ? coming.slice(0, NEXT_SHOWN) : coming, now));
    if (!short) foot("next", next);
    if (tab === "mine" && late.length) {
      title("Not started");
      parts.push(...rowsOf([...late].reverse(), now));
    }
  }

  failed("over", over);
  // A part may hold none that is over, and still not be the last.
  if (over && (over.state === "loading" || over.matches.length || over.foot)) {
    title("Results");
    if (over.state === "loading") parts.push({ key: "wait", kind: "wait" });
    parts.push(...rowsOf([...over.matches].sort(latestFirst), now));
    foot("over", over);
  }
  return parts;
}

/** Above what was found: how the search stands. */
export const foundSaid = (state: Listed["state"], count: number, more: boolean): string =>
  state === "loading" ? "Looking through all matches" : `${count}${more ? "+" : ""} found${state === "failed" ? " so far" : ""}`;

/**
 * What was looked for: of what is loaded at once, and what was found among all
 * matches there are. What is on first, then what comes, then what was.
 */
export function foundOf(loaded: readonly Match[], found: readonly Match[], words: string, now = new Date()): Match[] {
  const fit = loaded.filter((m) => [m.title, m.team1?.name, m.team2?.name, m.venue].some((v) => textHas(v, words)));
  const all = [...new Map([...fit, ...found].map((m) => [m.id, m])).values()].sort((a, b) => latestFirst(b, a));
  const coming = all.filter((m) => m.status === "scheduled" && !isOverdue(m, now));
  const was = all.filter((m) => !isLive(m) && !coming.includes(m));
  return [...all.filter(isLive), ...coming, ...was.reverse()];
}
