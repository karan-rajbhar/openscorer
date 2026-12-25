import { againWords } from "~/app/matches/[id]/score/after-match";
import type { RescheduleInput } from "~/app/matches/reschedule";
import { clubSideOptions } from "~/lib/club-side-text";
import { inningsBalls, rankPlayersByImpact } from "~/lib/cricket";
import type { ClubSide } from "~/lib/firebase/types";
import { localDateTimeToIso, toLocalDateTimeInput } from "~/lib/local-datetime";
import type { Match } from "~/lib/match-types";
import { NO_SHOW } from "~/lib/no-show";
import { reportTitle } from "~/lib/reports/words";
import { matchReport } from "../files/app-files";
import { bpoOf, isLive } from "./match-words";
import { hasPlayed, REPLACE } from "./replace";

/** What "⋯" on a match's page leads on to: each is a step inside the same sheet. `report`: its scorecard as a file; `flag`: that it should not be here. */
export const STEPS = ["report", "wrong", "flag", "when", "noShow", "club", "delete"] as const;
export type Step = (typeof STEPS)[number];

/** A step's name, on its row and above what it shows. */
export function stepName(step: Step, match: Match): string {
  switch (step) {
    case "report": return "Full match report";
    case "wrong": return "Something wrong?";
    case "flag": return reportTitle("match");
    case "when": return "Day, time, ground or umpires";
    case "noShow": return NO_SHOW;
    case "club": return match.club_id ? "Change its club" : "Add it to a club";
    case "delete": return "Delete the match";
  }
}

export interface MoreItem { key: Step | "again" | "fix" | "replace" | "scorers" | "stream"; title: string; note?: string }

const isOver = (match: Match) => match.status === "completed" || match.status === "abandoned";
export const hasEnded = (match: Match) => isOver(match) || match.status === "cancelled";

/** What the one looking may: score it, run the graphics of its stream, delete it, say which club it is for, play it once more. */
interface Rights { scorer: boolean; streamer: boolean; organiser: boolean; club: boolean; again: boolean }

/** What "⋯" offers: first what is for reading and what puts a mistake right, then what changes the match. */
export function moreOf(match: Match, { scorer, streamer, organiser, club, again }: Rights): MoreItem[][] {
  const step = (key: Step): MoreItem => ({ key, title: stepName(key, match) });
  const read: MoreItem[] = [];
  if (again) read.push({ key: "again", title: "Play again", note: againWords(match) });
  if (isOver(match) && matchReport(match)) read.push({ ...step("report"), note: "PDF, to share or download" });
  if (match.status === "completed") read.push(scorer ? { key: "fix", title: "Correct a mistake" } : step("wrong"));
  if (scorer && hasPlayed(match)) read.push({ key: "replace", ...REPLACE });
  // Its link is open to all, as on the site; a stream that outlasts the last ball is theirs who run it.
  if (!hasEnded(match) || scorer || streamer) read.push({ key: "stream", title: "Stream this match", note: "The score on top of your video" });
  read.push(step("flag"));
  const change: MoreItem[] = [];
  if (scorer && !isOver(match)) change.push({ key: "scorers", title: "Scorers", note: "Who may score this match" });
  if (organiser && match.status === "scheduled") change.push(step("when"));
  // Once it has begun, the scoring page ends it.
  if (scorer && match.status === "scheduled") change.push(step("noShow"));
  if (club) change.push(step("club"));
  if (organiser) change.push(step("delete"));
  return [read, change].filter((group) => group.length > 0);
}

/** For a scorer. A chat opens with the cursor at the end: there goes what is wrong. */
export const mistakeMessage = (match: Match, site: string): string =>
  `Something looks wrong in the scorecard of ${match.team1.name} v ${match.team2.name}:\n${site}/matches/${match.id}?tab=scorecard\nWhat is wrong: `;

export interface When { day: string; time: string; venue: string; umpire1: string; umpire2: string }

/** When and where it is to be, by this phone's clock, as the site has it, and who umpires. */
export function whenOf(match: Match): When {
  const [day = "", time = "10:00"] = toLocalDateTimeInput(match.scheduled_at).split("T");
  return { day, time, venue: match.venue ?? "", umpire1: match.umpire1_name ?? "", umpire2: match.umpire2_name ?? "" };
}

/** What the server is sent; null as long as there is no day, or nothing new. All of it, as what is not sent is taken off the match. */
export function moveOf(match: Match, when: When): RescheduleInput | null {
  const was = whenOf(match);
  const scheduledAt = localDateTimeToIso(when.day, when.time);
  if (!scheduledAt || (Object.keys(was) as (keyof When)[]).every((part) => when[part].trim() === was[part].trim())) return null;
  return { scheduledAt, venue: when.venue.trim() || null, umpire1Name: when.umpire1.trim() || null, umpire2Name: when.umpire2.trim() || null };
}

/** Chosen to take a match out of its club. */
export const NO_CLUB = "none";

interface ClubChange {
  /** The club, and whose players count for it; null while there is nothing to save. */
  change: { club: string | null; side: ClubSide } | null;
  button: string;
  /** Said once it is done. */
  done: string;
  /** What it means, under the choice. */
  note: string | null;
}

/** What saving would do to a match's club. `club`: an id, `NO_CLUB`, or empty while none is chosen. */
export function clubChangeOf(match: Match, clubs: readonly { id: string; name: string }[], club: string, side: ClubSide | null): ClubChange {
  const now = match.club_id ?? null;
  const called = (id: string | null) => clubs.find((c) => c.id === id)?.name ?? match.club?.name ?? "the club";
  if (club === NO_CLUB) {
    return { change: now ? { club: null, side: "both" } : null, button: `Take it out of ${called(now)}`, done: `Taken out of ${called(now)}`, note: `The match leaves the figures of ${called(now)}.` };
  }
  if (!club) return { change: null, button: "Choose a club", done: "", note: null };
  const same = club === now && side === (match.club_side ?? "both");
  return {
    change: side && !same ? { club, side } : null,
    button: club === now ? "Save" : `Add to ${called(club)}`,
    done: club === now ? "Saved" : `Added to ${called(club)}`,
    note: clubSideOptions(match.team1.name, match.team2.name).find((o) => o.value === side)?.description ?? null,
  };
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What goes with a match that is deleted, by name. */
export function lostWith(match: Match): string {
  const balls = (match.innings ?? []).reduce((sum, inn) => sum + inningsBalls(inn, bpoOf(match)), 0);
  const players = rankPlayersByImpact(match).length;
  const cup = match.tournament?.name ?? match.tournament_snapshot?.name;
  return [
    isLive(match) && "It is being played now.",
    balls ? `Its scorecard and ${count(balls, "ball")} go${players ? `, and what ${count(players, "player")} did in it leaves their figures` : ""}.` : "No ball was bowled in it.",
    cup && (isOver(match) ? `The table of ${cup} is worked out again without it.` : `It leaves the matches of ${cup}.`),
    "This cannot be undone.",
  ].filter(Boolean).join(" ");
}

/** How many of the open pages, from the top, are of this match: its scoring page may lie under its own. */
export function pagesOnTop(match: Match, open: readonly { params?: object }[]): number {
  const other = [...open].reverse().findIndex((page) => (page.params as { id?: string } | undefined)?.id !== match.id);
  return other < 0 ? open.length : other;
}
