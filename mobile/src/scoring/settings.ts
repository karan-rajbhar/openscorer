import type { MatchSettings } from "~/app/matches/[id]/score/match-settings";
import { FORMAT_PRESETS, LIMITS } from "~/app/matches/create/match-setup";
import { dlsRevisionFor, matchFormatLabel, namedFormat, oversFromBalls, overWord } from "~/lib/cricket";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { oversGovern } from "~/lib/match-changes";
import type { Innings, Match } from "~/lib/match-types";
import { isTwoInningsMatch } from "~/lib/multi-innings";

/** What a scorer may change of a match's settings, and what that does. No phone code: tested with the site. */

/** The innings still open, as the server looks for it. */
const openOf = (match: Match): Innings | null =>
  match.innings?.find((i) => i.innings_number === (match.current_innings ?? 1) && !i.is_completed) ?? null;

/** The chase whose target a rain break moves: not a super over's, nor a fourth innings'. */
export function chaseOf(match: Match): Innings | null {
  const inn = openOf(match);
  return match.status === "live" && inn && inn.innings_number === 2 && !isTwoInningsMatch(match) && inn.target_runs ? inn : null;
}

interface Room { min: number; max: number; why: string | null }

/** How far each number can go: never to where the innings in play would be over already. */
export function roomFor(match: Match, now: MatchSettings) {
  const open = openOf(match);
  const bpo = now.ballsPerOver;
  const balls = open?.total_balls ?? 0;
  const down = open?.total_wickets ?? 0;
  const max = isTwoInningsMatch(match) ? LIMITS.inningsOvers.max : LIMITS.overs.max;
  const overs: Room | null = isTwoInningsMatch(match) && !match.overs_per_innings ? null
    : open && balls > 0 && oversGovern(match, open.innings_number)
      ? { min: Math.floor(balls / bpo) + 1, max, why: `${oversFromBalls(balls, bpo)} are bowled already` }
      : { min: LIMITS.overs.min, max, why: null };
  const wickets: Room = open && down > 0 && !isSuperOverInnings(match, open.innings_number)
    ? { min: down + 1, max: LIMITS.wickets.max, why: `${down} ${down === 1 ? "is" : "are"} down already` }
    : { min: LIMITS.wickets.min, max: LIMITS.wickets.max, why: null };
  return { overs, wickets, ballsPerOver: !(match.innings ?? []).some((i) => (i.total_balls ?? 0) > 0) };
}

/** What it can be called. A match of two innings each keeps what it was made as. */
export const formatsFor = (match: Match): (readonly [string, string])[] =>
  isTwoInningsMatch(match) ? [] : [["T20", "T20"], ["T10", "T10"], ["ODI", "One day (ODI)"], ["Custom", "Other"]];

/** Only what this person changed goes to the server: the rest may have changed meanwhile. A match keeps its name when it is left empty. */
export function changedSettings(was: MatchSettings, now: MatchSettings): Partial<MatchSettings> {
  const sent = { ...now, title: now.title.trim() || was.title };
  return Object.fromEntries(Object.entries(sent).filter(([key, value]) => value !== was[key as keyof MatchSettings]));
}

const CREDITED = ["wideCountsAsBallFaced", "noBallCountsAsBallFaced", "wideRunsToBatsman", "noballExtrasToBatsman"] as const;

/** What saving these does besides the change itself: the overs and what they leave as it is, the balls counted again. */
export function settingsNotes(match: Match, changed: Partial<MatchSettings>): string[] {
  const chase = chaseOf(match);
  const own = chase && dlsRevisionFor(match, 2);
  const over = match.status === "completed" || match.status === "abandoned";
  const played = (match.innings ?? []).some((i) => (i.total_balls ?? 0) > 0);
  const cut = changed.oversPerInnings;
  const named = { match_format: changed.matchFormat, overs_per_innings: cut ?? match.overs_per_innings };
  const its = FORMAT_PRESETS.find((p) => p.format === changed.matchFormat)?.overs;
  return [
    its && !namedFormat(named) ? `${changed.matchFormat} means ${its} overs a side. The match is shown as ${matchFormatLabel(named)}.` : null,
    cut === undefined ? null
      : own ? `The chase keeps its own ${own.overs} ${overWord(own.overs)} and its target of ${chase.target_runs}.`
      : chase ? `Both innings count as ${cut} ${overWord(cut)}. The target stays ${chase.target_runs}.`
      : null,
    over && (cut !== undefined || changed.wicketsPerInnings !== undefined) ? "The result stays as it is." : null,
    played && CREDITED.some((key) => changed[key] !== undefined) ? "Every ball so far is counted again for its batter. The totals stay." : null,
  ].filter((line) => line !== null);
}
