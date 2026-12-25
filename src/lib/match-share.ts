/**
 * What a shared match link shows (page title, Open Graph / Twitter text
 * and the generated preview image), from the match document alone: its
 * team snapshots and `innings_summary` (one read; a live match's innings in
 * progress is re-read, see `loadShareMatch`).
 */

import {
  chaseLine,
  displayStatusOf,
  formatMatchResult,
  goingOn,
  matchFormatLabel,
} from "./cricket";
import type { MatchesRow } from "./firebase/types";
import { ref, scoreFigures } from "./match-lines";
import { isTwoInningsMatch, lastMainInningsOf } from "./multi-innings";

export type ShareMatch = Pick<
  MatchesRow,
  | "id"
  | "title"
  | "status"
  | "team1_id"
  | "team2_id"
  | "team1_snapshot"
  | "team2_snapshot"
  | "innings_summary"
  | "balls_per_over"
  | "result_description"
  | "winning_team_id"
  | "through"
  | "venue"
  | "match_format"
  | "overs_per_innings"
  | "innings_per_side"
  | "dls_revision"
  | "created_by"
>;

export interface ShareSide {
  name: string;
  shortName: string | null;
  /** "145/6" ("306 & 88/3" batting twice), or null before the side bats. */
  score: string | null;
  /** "18.2", or null before the side bats, or when it bats twice. */
  overs: string | null;
  batting: boolean;
  /** "Batting now", "Innings closed", "Yet to bat" or "" (finished). */
  note: string;
}

export interface MatchShareSummary {
  title: string;
  description: string;
  /** "Live", "Result", "Scheduled", ... */
  status: string;
  sides: [ShareSide, ShareSide];
  /** Result, or format and venue. */
  footer: string;
  /**
   * The footer in the picture, where a line does not wrap: who goes through
   * from a match that nobody won has one of its own.
   */
  lines: string[];
  /** Changes with the score, the names and who goes through (cache key for the image URL). */
  version: string;
}

type Entry = NonNullable<MatchesRow["innings_summary"]>[number];

const STATUS_LABEL: Record<string, string> = {
  live: "Live",
  completed: "Result",
  scheduled: "Scheduled",
  abandoned: "Abandoned",
  awarded: "Awarded",
  cancelled: "Cancelled",
};

const ballsOf = (inn: Entry, bpo: number): number =>
  inn.total_balls ??
  (inn.total_overs != null
    ? Math.floor(inn.total_overs) * bpo +
      Math.round((inn.total_overs % 1) * 10)
    : 0);

/** A side's score so far, from its innings: as in the page's header. */
function scoreOf(own: Entry[], twice: boolean, bpo: number) {
  const last = own.at(-1);
  if (!last) return null;
  const inn = { ...last, total_overs: last.total_overs ?? 0, total_balls: ballsOf(last, bpo) };
  const r = ref(inn, bpo, twice ? own.slice(0, -1) : []);
  return { score: scoreFigures(r), overs: twice ? null : r.overs };
}

/** "145/6 (18.2 ov)". */
const said = (s: Pick<ShareSide, "score" | "overs">) =>
  s.overs ? `${s.score} (${s.overs} ov)` : s.score;

/** "Strikers need 39 runs from 38 balls" while a chase is on. */
function chaseOf(
  match: ShareMatch,
  latest: Entry,
  bpo: number,
  sides: [ShareSide, ShareSide],
): string | null {
  if (latest.is_completed) return null;
  const name =
    latest.team_id === match.team1_id
      ? sides[0].name
      : latest.team_id === match.team2_id
        ? sides[1].name
        : "They";
  const { total_runs: runs, total_overs: overs } = latest;
  const inn = { ...latest, total_runs: runs ?? 0, total_overs: overs ?? 0, total_balls: ballsOf(latest, bpo) };
  return chaseLine(match, inn, name, bpo);
}

export function matchShareSummary(match: ShareMatch): MatchShareSummary {
  const bpo =
    match.balls_per_over && match.balls_per_over > 0 ? match.balls_per_over : 6;
  const innings = [...(match.innings_summary ?? [])].sort(
    (a, b) => (a.innings_number ?? 0) - (b.innings_number ?? 0),
  );
  const latest = innings[innings.length - 1] ?? null;
  const live = match.status === "live";
  const twice = isTwoInningsMatch(match);
  // Decided by a super over, the match still has the scores of its own innings.
  const own = live ? innings : innings.filter((i) => (i.innings_number ?? 0) <= lastMainInningsOf(match));

  const side = (
    teamId: string | null | undefined,
    snap: MatchesRow["team1_snapshot"],
    fallback: string,
  ): ShareSide => {
    const theirs = own.filter((i) => i.team_id === teamId);
    const last = theirs[theirs.length - 1];
    const s = scoreOf(theirs, twice, bpo);
    const batting = Boolean(
      live && last && latest && last.id === latest.id && !last.is_completed,
    );
    const finished =
      match.status === "completed" || match.status === "abandoned";
    return {
      name: snap?.name?.trim() || fallback,
      shortName: snap?.short_name ?? null,
      score: s?.score ?? null,
      overs: s?.overs ?? null,
      batting,
      note: batting
        ? "Batting now"
        : last
          ? finished
            ? ""
            : "Innings closed"
          : finished
            ? ""
            : "Yet to bat",
    };
  };
  const sides: [ShareSide, ShareSide] = [
    side(match.team1_id, match.team1_snapshot, "Team 1"),
    side(match.team2_id, match.team2_snapshot, "Team 2"),
  ];

  const vs = `${sides[0].name} vs ${sides[1].name}`;
  const ended = {
    ...match,
    team1: match.team1_snapshot,
    team2: match.team2_snapshot,
  };
  const desc = match.result_description?.trim() || "";
  const result = desc && formatMatchResult(ended);
  let title = vs;
  if (match.status === "completed" && result) {
    title = `${vs} — ${result}`;
  } else if (latest && (live || match.status === "completed")) {
    title = `${vs} — ${said(sides[latest.team_id === match.team2_id ? 1 : 0])}`;
  }

  const lines = sides
    .filter((s) => s.score)
    .map((s) => `${s.name} ${said(s)}`);
  const format = [matchFormatLabel(match), match.venue]
    .filter(Boolean)
    .join(" · ");
  const status =
    STATUS_LABEL[
      displayStatusOf({
        status: match.status ?? "",
        winning_team_id: match.winning_team_id,
      })
    ] ?? "Match";
  const chase = live && latest ? chaseOf(match, latest, bpo, sides) : null;
  const descriptionParts = [
    lines.join(", "),
    result || chase || (live ? "Live on OpenScorer" : format),
  ].filter(Boolean);

  const footer = result || chase || format;
  const on = goingOn(ended);

  return {
    title,
    description: descriptionParts.join(". "),
    status,
    sides,
    footer,
    lines: (on ? [desc, on] : [footer]).filter(Boolean),
    version: [
      match.status,
      ...sides.map((s) => s.name),
      ...(match.through?.team_ids ?? []),
      ...innings.map(
        (i) =>
          `${i.total_runs ?? 0}-${i.total_wickets ?? 0}-${i.total_balls ?? 0}`,
      ),
    ].join("_"),
  };
}
