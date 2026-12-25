/**
 * What comes by itself between the moments, and when: before the match, in
 * the breaks, after the end, between the overs, in a quiet spell. A plan, not
 * a timer: it follows from the live row, the time it was written and the
 * stored state alone, so the stream, the control room's preview and a page
 * opened in the middle show the same card at the same moment. Pure.
 */

import { resolveAutoRules, type AutoRuleId, type AutoRules } from "../auto-graphics";
import { oversLimitOf } from "../packages/shared/facts";
import type { BroadcastViewId } from "../types";
import { announcedAt, hasData, leftByHand, NOTICE_MS } from "./by-hand";
import { showPhaseOf, type ShowPhase } from "./phase";
import { quietThirds, thirdBetweenOvers } from "./thirds";
import type { Put, ShowInput, Turn } from "./types";

/** The camera's picture between two cards before the match. */
const PRE_GAP_MS = 20_000;
/** ... after every second card in a break and after the match. */
const GAP_MS = 15_000;
/** ... after the last ball of an innings: its own cards, the players walking off. */
const LAST_BALL_MS = 8_000;
/** ... while the openers walk out: the bowler is named any moment, and then every card goes. */
const OPENERS_MS = 30_000;
/** After the match nobody watches cards for longer. */
const AFTER_MS = 15 * 60_000;
/** A player of the match chosen later: the match is being read again. */
const BEST_MS = 4_000;

/** A full card may stand so long after an over's last ball: the next may come any time then. */
const OVER_CARD_UNTIL_MS = 16_000;
/** "End of over" in front of a full card, and what that card has to have left. */
const SHORT_OVER_END_MS = 5_000;
const OVER_CARD_WORTH_MS = 6_000;

const QUIET_MS = 75_000;
const QUIET_AGAIN_MS = 90_000;

interface Show extends ShowInput {
  rules: AutoRules;
  now: number;
  /** When the row was written, and when its last ball was: as this page shows them. */
  rowAt: number;
  ballAt: number;
}

const timeOf = (iso: string | null | undefined, delayMs: number): number | null =>
  iso ? Date.parse(iso) + delayMs : null;

function showOf(input: ShowInput, now: number): Show | null {
  const rowAt = timeOf(input.state.updated_at, input.delayMs);
  if (rowAt === null) return null;
  const ballAt = timeOf(input.state.last_change_at, input.delayMs) ?? rowAt;
  return { ...input, rules: resolveAutoRules(input.doc?.auto), now, rowAt, ballAt };
}

/**
 * An innings exists from the moment the last one ended, the first from the
 * toss, and before it there is the match. The row may have been written again
 * since (a squad), and the show goes on.
 */
function begunAt({ state, match, delayMs, rowAt }: Show): number {
  const n = state.innings_number;
  const since = n ? match?.innings?.find((i) => i.innings_number === n)?.created_at : match?.created_at;
  return timeOf(since, delayMs) ?? rowAt;
}

const PLANS: Record<ShowPhase, (show: Show) => Turn[]> = {
  pre: beforeMatch,
  play: inPlay,
  pause: whilePlayStops,
  break: betweenInnings,
  done: afterMatch,
};

/** The turns around `now`, in order and never two at once: a loop's present round and its next. */
export function turnsAround(input: ShowInput, now: number): Turn[] {
  const show = showOf(input, now);
  // While the tournament's data is being read nobody knows what the turns are.
  if (!show || input.snapshots === undefined) return [];
  // The producer took two off in a row: they want the picture.
  if ((input.doc?.cleared?.rest ?? -Infinity) > show.rowAt) return [];
  return PLANS[showPhaseOf(input.state, announcedAt(input) !== null)](show).flatMap(
    (turn) => leftByHand(turn, input) ?? [],
  );
}

// ---- laying cards out in time ----------------------------------------------------

/** So long of the camera's picture, or of a graphic. */
interface Slot {
  ms: number;
  rule?: AutoRuleId;
  put?: Put;
}

const views = (...ids: BroadcastViewId[]): Put[] => ids.map((view) => ({ kind: "view", view }));

/** Those that have data, if their rule is on. */
function cards(show: Show, rule: AutoRuleId, puts: readonly Put[]): Slot[] {
  const { on, seconds } = show.rules[rule];
  return on ? puts.filter((put) => hasData(put, show)).map((put) => ({ ms: seconds * 1000, rule, put })) : [];
}

const lengthOf = (slots: readonly Slot[]) => slots.reduce((sum, slot) => sum + slot.ms, 0);

/** Each is known by when it begins: after a correction the same card is another turn. */
function inOrder(loop: string, from: number, slots: readonly Slot[]): Turn[] {
  let at = from;
  return slots.flatMap(({ ms, rule, put }) => {
    const start = at;
    at += ms;
    return rule && put ? [{ id: `${loop}-${start}`, rule, from: start, until: at, put }] : [];
  });
}

/** Round and round from `from` on. */
function inRounds(loop: string, from: number, slots: readonly Slot[], now: number): Turn[] {
  const round = lengthOf(slots);
  if (!round) return [];
  const n = Math.max(0, Math.floor((now - from) / round));
  return [n, n + 1].flatMap((k) => inOrder(loop, from + k * round, slots));
}

/** The gap after every second card, and after the last one. */
const inPairs = (slots: readonly Slot[], gap: Slot): Slot[] =>
  slots.flatMap((slot, i) => (i % 2 || i === slots.length - 1 ? [slot, gap] : [slot]));

// ---- the cards -------------------------------------------------------------------

/** The table and the leaders. A control room may have sent the wickets as "the" list. */
const tables = ({ snapshots }: Show): Put[] =>
  snapshots?.leaderboard && snapshots.leaderboard.title === snapshots.mostWickets?.title
    ? views("20", "43")
    : views("20", "43", "47");

/** An innings' batting and bowling. The third and the fourth have only the scorecard of the innings in play. */
const scorecards = (show: Show, innings: number): Put[] =>
  innings === 1
    ? views("2", "3")
    : innings === 2
      ? views("4", "5")
      : innings === show.state.innings_number
        ? [{ kind: "card", card: "scorecard" }]
        : [];

const TARGET: Put = { kind: "strap", strap: { id: "target", type: "target", title: "", durationMs: -1 } };

/** A break's cards; between them the lower third says what the side needs. */
function breakCards(show: Show, innings: number): Slot[] {
  const says = show.rules.break_cards.on && hasData(TARGET, show);
  return inPairs(
    cards(show, "break_cards", [...scorecards(show, innings), ...views("21", "22", "45"), ...tables(show), ...views("46")]),
    { ms: GAP_MS, ...(says && { rule: "break_cards", put: TARGET }) },
  );
}

// ---- the parts of a match --------------------------------------------------------

function beforeMatch(show: Show): Turn[] {
  const { state, rules, rowAt, now } = show;
  const teams = [...views("6", "7"), ...tables(show), ...views("46")];
  const tossed = !!state.toss_winner_team_id;
  // The toss has its card at once when it is made: here it comes round last.
  const toss: Put[] = tossed && rules.toss.on ? [{ kind: "card", card: "toss" }] : [];
  const puts = tossed ? [...teams, ...views("13"), ...toss] : [...views("13"), ...teams];
  const slots = cards(show, "pre_match", puts).flatMap((slot) => [{ ms: PRE_GAP_MS }, slot]);
  const from = state.striker_id
    ? rowAt + OPENERS_MS - PRE_GAP_MS
    : begunAt(show) + (toss.length ? rules.toss.seconds * 1000 : 0);
  return inRounds("pre", from, slots, now);
}

function betweenInnings(show: Show): Turn[] {
  const { state, rowAt, now } = show;
  const n = state.innings_number ?? 1;
  const loop = breakCards(show, state.innings_completed ? n : n - 1);
  if (state.striker_id || state.bowler_id) return inRounds("openers", rowAt + OPENERS_MS, loop, now);
  const from = state.innings_completed ? rowAt : begunAt(show);
  const first = [{ ms: LAST_BALL_MS }, ...cards(show, "innings_break", views("14"))];
  return [
    ...inOrder("summary", from, first),
    ...inRounds("break", from + lengthOf(first), loop, now),
  ];
}

/** Tea, lunch, stumps, or what the producer announced: that is seen first. */
function whilePlayStops(show: Show): Turn[] {
  const from = Math.max(show.rowAt, announcedAt(show) ?? 0);
  const loop = breakCards(show, show.state.innings_number ?? 1);
  return inRounds("pause", from + NOTICE_MS, loop, show.now);
}

function afterMatch(show: Show): Turn[] {
  const { match, delayMs, rowAt, ballAt, now } = show;
  const end = timeOf(match?.actual_end_time, delayMs) ?? ballAt;
  const result = cards(show, "match_result", [{ kind: "card", card: "result" }]);
  const best = cards(show, "after_match", views("29"));
  let from = end;
  let first: Slot[] = [{ ms: LAST_BALL_MS }, ...result, ...best];
  let until = end + AFTER_MS;
  // Chosen when their turn was over, or the whole show: they come at once.
  if (best.length && rowAt > end + LAST_BALL_MS + lengthOf(result)) {
    from = rowAt;
    first = [{ ms: BEST_MS }, ...best];
    until = Math.max(until, from + lengthOf(first));
  }
  const gap = { ms: GAP_MS };
  const loop = inPairs(cards(show, "after_match", views("2", "3", "4", "5", "22", "20", "44", "46")), gap);
  return [
    ...inOrder("end", from, first),
    ...inRounds("after", from + lengthOf([...first, gap]), loop, now),
  ].filter((turn) => turn.from < until);
}

function inPlay(show: Show): Turn[] {
  const { state, rules, ballsPerOver, rowAt } = show;
  const { on, seconds } = rules.between_overs;
  const quiet = on ? quietThirds(state, ballsPerOver) : [];
  return [
    ...betweenOvers(show),
    ...quiet.map((put, i): Turn => {
      const from = rowAt + QUIET_MS + i * QUIET_AGAIN_MS;
      return { id: `quiet-${rowAt}-${i}`, rule: "between_overs", from, until: from + seconds * 1000, put };
    }),
  ];
}

// ---- between two overs -----------------------------------------------------------

/** The last ball's own card, which everything else waits for. */
function lastBallCardMs({ state, rules }: Show): number {
  const rule = state.last_ball_runs === 4 ? rules.sting_four : state.last_ball_runs === 6 ? rules.sting_six : null;
  return rule?.on ? rule.seconds * 1000 : 0;
}

/** Every few overs a full card, in turn, but never in an innings' last two. */
function overCard(show: Show): Turn | null {
  const { state, ballsPerOver, ballAt } = show;
  const over = (state.total_balls ?? 0) / ballsPerOver;
  const limit = oversLimitOf(state);
  const every = limit === null || limit > 20 ? 10 : limit > 10 ? 5 : 3;
  if (over % every || (limit !== null && over >= limit - 2)) return null;
  const innings = state.innings_number ?? 1;
  const all = cards(show, "over_cards", [...scorecards(show, innings), ...views(innings === 1 ? "21" : "22", "20")]);
  const card = all[(over / every - 1 + 2 * (innings - 1)) % all.length];
  const from = ballAt + lastBallCardMs(show) + SHORT_OVER_END_MS;
  const until = Math.min(from + (card?.ms ?? 0), ballAt + OVER_CARD_UNTIL_MS);
  return card && until - from >= OVER_CARD_WORTH_MS
    ? { id: `over-card-${ballAt}`, rule: card.rule!, from, until, put: card.put! }
    : null;
}

/** How long "End of over" stands: in front of a full card it is short. */
function overEndMs(show: Show): number {
  const { on, seconds } = show.rules.over_end;
  return on ? Math.min(seconds * 1000, overCard(show) ? SHORT_OVER_END_MS : Infinity) : 0;
}

export const overEndMsOf = (input: ShowInput, now: number): number => {
  const show = showOf(input, now);
  return show ? overEndMs(show) : Infinity;
};

function betweenOvers(show: Show): Turn[] {
  const { state, rules, ballsPerOver, rowAt, ballAt } = show;
  const over = (state.total_balls ?? 0) / ballsPerOver;
  // Brought back to its end by an undo or a correction, the over is no news.
  const news = state.events?.some((e) => e.type === "over_end" || e.type === "new_bowler");
  if (!over || over % 1 || state.this_over_balls || !news) return [];
  // The wicket has its own lines.
  if (state.last_ball_is_wicket) return [];
  const card = state.bowler_id ? null : overCard(show);
  if (card) return [card];
  const put = rules.between_overs.on && thirdBetweenOvers(state, ballsPerOver);
  if (!put) return [];
  let from = ballAt + lastBallCardMs(show) + overEndMs(show);
  // Named already, the next bowler has a line of their own first.
  if (state.bowler_id && rowAt < from && rules.new_bowler.on) from += rules.new_bowler.seconds * 1000;
  return [{ id: `over-${ballAt}`, rule: "between_overs", from, until: from + rules.between_overs.seconds * 1000, put }];
}
