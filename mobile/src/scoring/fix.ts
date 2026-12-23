import type { LoggedBall } from "~/app/matches/[id]/score/ball-correction";
import type { FixStart } from "~/app/matches/[id]/score/fix-mistake";
import { readBallLabel } from "~/lib/ball-label";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import type { Innings, Match } from "~/lib/match-types";
import { isTwoInningsMatch } from "~/lib/multi-innings";
import { isPendingBallId } from "~/lib/scoring-prediction";

/** Correcting a ball or an over: what is listed, and what a change is said to do. No phone code: tested with the site. */

const inOrder = (match: Pick<Match, "innings">): Innings[] =>
  [...(match.innings ?? [])].sort((a, b) => a.innings_number - b.innings_number);

/** "TIG", "LIO", then "TIG 2nd" or "SO TIG": short enough to stand side by side. */
export function inningsTabs(match: Match): { value: string; label: string }[] {
  const innings = inOrder(match);
  return innings.map((inn, i) => {
    const team = inn.team_id === match.team2_id ? match.team2 : match.team1;
    const name = team?.short_name?.trim() || team?.name || "Team";
    if (isSuperOverInnings(match, inn.innings_number) && !isTwoInningsMatch(match)) return { value: inn.id, label: `SO ${name}` };
    return { value: inn.id, label: innings.slice(0, i).some((x) => x.team_id === inn.team_id) ? `${name} 2nd` : name };
  });
}

/** The innings to look in first: the one in play, or the one just over until this one has a ball. */
export function firstInnings(match: Match, currentId: string | null | undefined): string | null {
  const innings = inOrder(match);
  const at = innings.findIndex((i) => i.id === currentId);
  const now = innings[at] ?? innings.at(-1);
  if (at > 0 && !now?.total_balls && !now?.total_runs) return innings[at - 1]!.id;
  return now?.id ?? null;
}

/**
 * The match's balls, with the over on show as this phone has it: a ball just
 * tapped is there before the server has it, and one taken back is gone.
 */
export function withThisOver(log: readonly LoggedBall[], shown: readonly LoggedBall[], inningsId: string | null | undefined): LoggedBall[] {
  if (!inningsId || shown.length === 0) return [...log];
  const overs = new Set(shown.map((b) => b.over_number ?? 0));
  return [
    ...log.filter((b) => b.innings_id !== inningsId || !overs.has(b.over_number ?? 0)),
    ...shown.map((b, i) => ({ ...b, innings_id: inningsId, seq: i })),
  ];
}

/**
 * A ball that is being corrected, as it is now; null while the balls are read
 * again (`waiting`) and may say otherwise. From how it was when it was tapped,
 * it would get back what was put right since, here or by the other scorer.
 */
export function ballNow(tapped: LoggedBall, shown: readonly LoggedBall[], log: readonly LoggedBall[] | undefined, waiting: boolean): LoggedBall | null {
  const now = [...shown, ...(log ?? [])].find((b) => b.id === tapped.id);
  return now ?? (waiting && !isPendingBallId(tapped.id) ? null : tapped);
}

/** Who bowled an over: two where the second had to finish it. */
export const bowlersOf = (balls: readonly LoggedBall[], nameOf: (id: string | null | undefined) => string): string =>
  [...new Set(balls.map((b) => b.bowler_id))].map(nameOf).join(", ");

/** The over that is open and how many are listed: the last one, or back from a ball its own, however early it was. */
export function listFrom(overs: readonly { over: number; balls: readonly LoggedBall[] }[], start: FixStart | null, many: number): { over: number | undefined; count: number } {
  const at = start && start.mode !== "bowler" ? overs.findIndex((o) => o.balls.some((b) => b.id === start.ballId)) : -1;
  return { over: overs[Math.max(at, 0)]?.over, count: Math.max(many, at + 1) };
}

/** Why overs are missing from the list (null: none are). */
export function missingOvers({ offline, loaded, unsent }: { offline: boolean; loaded: boolean; unsent: number }): string | null {
  if (!offline) return null;
  if (!loaded) return "No signal: only this over can be corrected now.";
  return unsent > 0 ? "No signal: overs that are not sent yet are missing here." : null;
}

/** The target that goes with this innings' total (null: it sets none, or one changed by hand). */
function targetFor(match: Match, inningsId: string | null | undefined, runs: number): number | null {
  const set = match.innings?.find((i) => i.id === inningsId);
  const chase = set && match.innings?.find((i) => i.innings_number === set.innings_number + 1);
  return chase?.target_runs === (set?.total_runs ?? 0) + 1 ? runs + 1 : null;
}

/**
 * "Four becomes 1 run. Total 87/3 becomes 84/3. The target becomes 85." from
 * the balls' labels; null where none of that moves.
 */
export function changeWords(
  match: Match,
  inningsId: string | null | undefined,
  was: string,
  now: string,
  total: { before: string; after: string } | null | undefined,
): string | null {
  const target = total && match.status !== "completed" ? targetFor(match, inningsId, Number.parseInt(total.after, 10)) : null;
  return [
    was === now ? null : `${readBallLabel(was).spoken} becomes ${readBallLabel(now).spoken.toLowerCase()}.`,
    total ? `Total ${total.before} becomes ${total.after}.` : null,
    total && match.status === "completed" ? "The result is worked out again." : null,
    target === null ? null : `The target becomes ${target}.`,
  ].filter(Boolean).join(" ") || null;
}
