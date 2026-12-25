/**
 * The strip under a score bar. It says one thing that stays, large (the
 * chase: {@link infoPill}), and the rest in turns, two or three facts at a
 * time ({@link infoTurns}): all of them at once would be too small to read on
 * a phone. Nothing is made up: a fact without its figure is not there.
 */

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { Innings, Match } from "~/lib/match-types";
import { playBreakName } from "~/lib/multi-innings";
import type { LiveMatchState } from "../../types";
import { chaseLine, inningsNo, projectedTotals, shortName } from "./derive";
import {
  ballsPerOverOf,
  inningsBreakOf,
  inningsTeamName,
  overlayPhaseOf,
  oversText,
  scoreOf,
  teamCode,
  tossLineOf,
} from "./facts";
import { standingOf } from "./marks";

export interface InfoFact {
  /** Small, before the value ("Partnership"). None: `value` is a sentence. */
  label?: string;
  value: string;
}

export interface InfoTurn {
  /** Stays the same while its figures change. */
  id: "day" | "super" | "rates" | "stand" | "first" | "best" | "toss" | "place" | "sponsor";
  facts: InfoFact[];
}

const rate = (r: number | null | undefined) =>
  typeof r === "number" && Number.isFinite(r) ? r.toFixed(2) : null;

/** "156/5 (20)", "98/3 (12.4)". */
const inningsScore = (i: Innings, bpo: number) =>
  `${scoreOf(i)} (${oversText(i.total_balls ?? 0, bpo).replace(/\.0$/, "")})`;

/** Only facts whose value is known. */
const facts = (...all: Array<[label: string | undefined, value: string | number | null | undefined | false]>): InfoFact[] =>
  all.flatMap(([label, value]) =>
    value === null || value === undefined || value === false || value === "" ? [] : [{ label, value: String(value) }],
  );

/** After a tie: an over each. A Test's third innings is none. */
const inSuperOver = (state: LiveMatchState) =>
  state.innings_per_side !== 2 && (state.innings_number ?? 1) >= 3;

/** What matters now, as a sentence, and the figures a chase's sentence is made of. */
export interface InfoNow {
  text: string;
  facts: InfoFact[];
}

/** What a chase in play needs; only the runs where no overs run out (a Test's last innings). */
export function needNow(state: LiveMatchState, ballsPerOver = 6): InfoNow | null {
  const chase = chaseLine(state, ballsPerOver);
  if (chase) return { text: chase.text, facts: facts(["Need", chase.runsNeeded], ["Balls", chase.ballsRemaining]) };
  const open = state.target_runs && !state.innings_completed && state.balls_remaining === null && (state.runs_needed ?? 0) > 0;
  return open ? { text: `Need ${state.runs_needed} to win`, facts: facts(["Need", state.runs_needed]) } : null;
}

/** What stays: "Need 19 from 8 balls", "Need 19 to win", "Innings break", "Super over". Null when nothing is that important. */
export function infoNow(state: LiveMatchState, match?: Match | null): InfoNow | null {
  const phase = overlayPhaseOf(state);
  if (phase === "pre" || phase === "done") return null;
  if (state.innings_per_side === 2 && state.play_break) return { text: playBreakName(state.play_break), facts: [] };
  if (phase === "break") return { text: "Innings break", facts: [] };
  return needNow(state, ballsPerOverOf(match)) ?? (inSuperOver(state) ? { text: "Super over", facts: [] } : null);
}

/** Its sentence. */
export const infoPill = (state: LiveMatchState, match?: Match | null): string | null => infoNow(state, match)?.text ?? null;

/** The facts in turns, the most wanted first. `sponsorLine`: what the link says of a sponsor. */
export function infoTurns(
  state: LiveMatchState,
  match?: Match | null,
  sponsorLine?: string | null,
): InfoTurn[] {
  const bpo = ballsPerOverOf(match);
  const phase = overlayPhaseOf(state);
  const test = state.innings_per_side === 2;
  const chasing = !!state.target_runs && !state.innings_completed;
  const turns: Array<[InfoTurn["id"], InfoFact[]]> = [];
  const innings = match?.innings ?? [];
  const codeOf = (teamName: string) =>
    teamName === state.team2_name ? teamCode(state.team2_short_name, teamName) : teamCode(state.team1_short_name, teamName);

  if (test && phase === "live") {
    turns.push(["day", facts([undefined, `Day ${state.day ?? 1}`], [undefined, standingOf(state, match)])]);
  }

  // In its chase what is needed has the pill.
  if (phase === "live" && chasing && inSuperOver(state)) turns.push(["super", facts([undefined, "Super over"])]);

  if (phase === "live") {
    const projected = projectedTotals(state, bpo, [10]);
    // Before the first ball there is no rate yet.
    const runRate = (state.total_balls ?? 0) > 0 && rate(state.current_run_rate);
    turns.push([
      "rates",
      chasing
        ? facts(["Target", state.target_runs], ["Run rate", runRate], ["Needed", rate(state.required_run_rate)])
        : facts(
            ["Run rate", runRate],
            ["Projected", !test && projected.find((p) => p.current)?.total],
            ["At 10 an over", !test && projected.find((p) => !p.current)?.total],
          ),
    ]);
    const out = state.last_wicket;
    turns.push([
      "stand",
      facts(
        ["Partnership", (state.partnership_balls ?? 0) > 0 && !state.bats_alone && `${state.partnership_runs ?? 0} (${state.partnership_balls})`],
        ["Last wicket", out?.name && `${shortName(out.name, 20)} ${out.runs ?? 0} (${out.balls ?? 0})`],
      ),
    ]);
  }

  if (phase === "break") {
    const over = inningsBreakOf(state, innings);
    turns.push([
      "first",
      facts(
        [over ? codeOf(inningsTeamName(state, over.innings, match?.team1_id)) : undefined, over && inningsScore(over.innings, bpo)],
        ["Target", over?.target ?? state.target_runs],
        ["Needed", over?.target && rate(state.required_run_rate) && `${rate(state.required_run_rate)} an over`],
      ),
    ]);
  } else if (chasing && !test) {
    // The one that set the target: a super over's own.
    const first = inningsNo(innings, (state.innings_number ?? 2) - 1);
    turns.push(["first", first ? facts([codeOf(inningsTeamName(state, first, match?.team1_id)), inningsScore(first, bpo)]) : []]);
  }

  if (phase === "done") turns.push(["best", facts(["Player of the match", match?.player_of_the_match?.full_name])]);
  turns.push(["toss", facts([undefined, phase === "pre" || (state.total_balls ?? 0) < 30 || phase === "done" ? tossLineOf(state, match) : null])]);
  turns.push(["place", facts([undefined, state.tournament_name], [undefined, state.venue])]);
  turns.push(["sponsor", facts([undefined, sponsorLine])]);
  return turns.filter(([, f]) => f.length).map(([id, f]) => ({ id, facts: f }));
}

/** How long each turn stays. */
export const INFO_TURN_MS = 7500;

/** The gallery holds one turn still, by number. */
export const InfoTurnContext = createContext<number | null>(null);

/** The turn that is on now: the next one every {@link INFO_TURN_MS}, wherever the list has grown or shrunk meanwhile. */
export function useInfoTurn(turns: readonly InfoTurn[], ms = INFO_TURN_MS): InfoTurn | null {
  const held = useContext(InfoTurnContext);
  const [id, setId] = useState<InfoTurn["id"] | null>(null);
  const latest = useRef(turns);
  useEffect(() => {
    latest.current = turns;
  });
  const many = turns.length > 1 && held === null;
  useEffect(() => {
    if (!many) return;
    const timer = setInterval(
      () =>
        setId((now) => {
          const list = latest.current;
          const at = list.findIndex((t) => t.id === now);
          return list[(Math.max(at, 0) + 1) % list.length]?.id ?? null;
        }),
      ms,
    );
    return () => clearInterval(timer);
  }, [many, ms]);
  if (held !== null) return turns.length ? turns[held % turns.length]! : null;
  return turns.find((t) => t.id === id) ?? turns[0] ?? null;
}
