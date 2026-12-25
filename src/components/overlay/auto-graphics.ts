/**
 * What a stream shows by itself: the producer's rules (`AutoRules`, stored in
 * `overlay_state.auto` as `Record<AutoRuleId, { on, seconds }>`), and which
 * graphics a new live row calls for at once ({@link autoGraphics}).
 *
 * Those moments come from `live_state.events` (what the delivery or crease
 * change did), and from the toss being set. Undo and edits publish no events,
 * so they fire nothing. What comes between the moments (before the match, in
 * the breaks, between the overs, after the end) follows from the time
 * (`show/turns.ts`); `show/director.ts` puts both on air, one at a time.
 *
 * Pure, and free of anything of the web: the phone app reads the rules too.
 */

import { formatDismissalType } from "~/lib/cricket";
import type { LiveEvent } from "~/lib/firebase/types";
import { oversWords } from "~/lib/overlay/strap-text";
import type {
  ActiveEventSting,
  ActiveLowerThirdStrap,
  LiveMatchState,
} from "./types";

export const AUTO_RULE_IDS = [
  "sting_four",
  "sting_six",
  "sting_wicket",
  "sting_free_hit",
  "batter_milestone",
  "bowler_milestone",
  "hat_trick",
  "partnership_milestone",
  "new_batter",
  "new_bowler",
  "over_end",
  "innings_break",
  "match_result",
  "toss",
  "batter_out",
  "pre_match",
  "between_overs",
  "over_cards",
  "break_cards",
  "after_match",
  "replay_four",
  "replay_six",
  "replay_wicket",
] as const;

export type AutoRuleId = (typeof AUTO_RULE_IDS)[number];

export interface AutoRule {
  on: boolean;
  /** How long the graphic stays up (replays: how long the replay scene holds). */
  seconds: number;
}

export type AutoRules = Record<AutoRuleId, AutoRule>;

/**
 * Defaults: event graphics on; replays off (they need OBS set up, see
 * `obs-bridge.ts`). Replay scenes hold 20 s: a replay buffer of the same
 * length covers a scorer who records the ball within ~10 s.
 */
export const DEFAULT_AUTO_RULES: AutoRules = {
  sting_four: { on: true, seconds: 4 },
  sting_six: { on: true, seconds: 5 },
  sting_wicket: { on: true, seconds: 6 },
  sting_free_hit: { on: true, seconds: 4 },
  batter_milestone: { on: true, seconds: 8 },
  bowler_milestone: { on: true, seconds: 8 },
  hat_trick: { on: true, seconds: 8 },
  partnership_milestone: { on: true, seconds: 8 },
  new_batter: { on: true, seconds: 8 },
  new_bowler: { on: true, seconds: 6 },
  over_end: { on: true, seconds: 8 },
  innings_break: { on: true, seconds: 30 },
  match_result: { on: true, seconds: 45 },
  toss: { on: true, seconds: 15 },
  batter_out: { on: true, seconds: 8 },
  // The show between the moments: how long each of its cards stays.
  pre_match: { on: true, seconds: 15 },
  between_overs: { on: true, seconds: 8 },
  over_cards: { on: true, seconds: 10 },
  break_cards: { on: true, seconds: 15 },
  after_match: { on: true, seconds: 15 },
  replay_four: { on: false, seconds: 20 },
  replay_six: { on: false, seconds: 20 },
  replay_wicket: { on: false, seconds: 20 },
};

/** Labels for the control room's rule list. */
export const AUTO_RULE_LABELS: Record<AutoRuleId, string> = {
  sting_four: "Four",
  sting_six: "Six",
  sting_wicket: "Wicket",
  sting_free_hit: "Free hit",
  batter_milestone: "Batter fifty and hundred",
  bowler_milestone: "Three and five wickets",
  hat_trick: "Hat-trick",
  partnership_milestone: "Partnership of 50, 100…",
  new_batter: "New batter",
  new_bowler: "New bowler",
  over_end: "End of over",
  innings_break: "Innings break card",
  match_result: "Result card",
  toss: "Toss card",
  batter_out: "Who is out, and how",
  pre_match: "Before the match: teams, toss, table",
  between_overs: "Between overs: the pair, the bowler, the chase",
  over_cards: "Every few overs: a scorecard or a chart",
  break_cards: "Innings break: scorecards and charts in turn",
  after_match: "After the match: scorecards and the table in turn",
  replay_four: "Replay fours (OBS)",
  replay_six: "Replay sixes (OBS)",
  replay_wicket: "Replay wickets (OBS)",
};

/** The rules as a producer finds them. */
export const AUTO_RULE_GROUPS: ReadonlyArray<{ title: string; ids: readonly AutoRuleId[] }> = [
  { title: "The show", ids: ["pre_match", "toss", "between_overs", "over_cards", "innings_break", "break_cards", "match_result", "after_match"] },
  { title: "Moments", ids: ["sting_four", "sting_six", "sting_wicket", "sting_free_hit", "batter_milestone", "bowler_milestone", "hat_trick"] },
  { title: "Lines under the picture", ids: ["batter_out", "new_batter", "new_bowler", "over_end", "partnership_milestone"] },
  { title: "Replays, with OBS", ids: ["replay_four", "replay_six", "replay_wicket"] },
];

/**
 * The rules that came with the show. A producer who had switched everything
 * off, on a page or an app that does not know them, does not get them.
 * Replays are not counted: those are OBS's.
 */
const SHOW_RULES: readonly AutoRuleId[] = ["batter_out", "pre_match", "between_overs", "over_cards", "break_cards", "after_match"];

/**
 * Rule ids stored before this set (the overlay's first automatic event
 * cards), and the rules each one now stands for.
 */
const LEGACY_RULE_IDS: Record<string, AutoRuleId[]> = {
  four: ["sting_four"],
  six: ["sting_six"],
  wicket: ["sting_wicket"],
  free_hit: ["sting_free_hit"],
  milestone: ["batter_milestone", "bowler_milestone", "hat_trick"],
};

/** Whether `id` is a current rule id. */
export function isAutoRuleId(id: string): id is AutoRuleId {
  return (AUTO_RULE_IDS as readonly string[]).includes(id);
}

/**
 * Stored rules (possibly partial, or with old ids) completed with the
 * defaults; a current id wins over an old one naming the same rule.
 */
export function resolveAutoRules(
  rules?: Partial<Record<string, Partial<AutoRule>>> | null,
): AutoRules {
  const out = { ...DEFAULT_AUTO_RULES };
  const stored = Object.entries(rules ?? {}).flatMap(([id, r]) =>
    typeof r?.on === "boolean" && !id.startsWith("replay_") ? [r.on] : [],
  );
  if (stored.length && !stored.includes(true)) {
    for (const id of SHOW_RULES) out[id] = { ...out[id], on: false };
  }
  const merged: Partial<Record<string, Partial<AutoRule>>> = {};
  for (const [old, ids] of Object.entries(LEGACY_RULE_IDS)) {
    const r = rules?.[old];
    if (r) for (const id of ids) merged[id] = r;
  }
  for (const id of AUTO_RULE_IDS) {
    if (rules?.[id]) merged[id] = rules[id];
  }
  for (const id of AUTO_RULE_IDS) {
    const r = merged[id];
    if (!r) continue;
    out[id] = {
      on: typeof r.on === "boolean" ? r.on : out[id].on,
      seconds:
        typeof r.seconds === "number" && r.seconds > 0 && r.seconds <= 600
          ? r.seconds
          : out[id].seconds,
    };
  }
  return out;
}

interface Timed {
  rule: AutoRuleId;
  /** Offset from now, ms: its turn when nothing else is on air. */
  at: number;
  durationMs: number;
}

export type AutoGraphic =
  | (Timed & { kind: "sting"; sting: ActiveEventSting })
  /** `who`: the player its event was about. */
  | (Timed & { kind: "strap"; strap: ActiveLowerThirdStrap; who: string | null })
  | (Timed & { kind: "card"; card: "toss" })
  | (Timed & { kind: "replay"; reason: "four" | "six" | "wicket" });

/** Same delivery, crease and score: a snapshot seen again fires nothing. */
function sameMoment(a: LiveMatchState, b: LiveMatchState): boolean {
  const keys: (keyof LiveMatchState)[] = [
    "status",
    "innings_number",
    "total_runs",
    "total_wickets",
    "total_balls",
    "last_ball_seq",
    "striker_id",
    "non_striker_id",
    "bowler_id",
    "toss_winner_team_id",
  ];
  return (
    keys.every((k) => (a[k] ?? null) === (b[k] ?? null)) &&
    JSON.stringify(a.events ?? []) === JSON.stringify(b.events ?? [])
  );
}

/** "74 (42)" for a batter at the crease, by id. */
function batterFigures(state: LiveMatchState, id: string | null): string | null {
  if (!id) return null;
  if (state.striker_id === id) {
    return `${state.striker_runs ?? 0} (${state.striker_balls ?? 0})`;
  }
  if (state.non_striker_id === id) {
    return `${state.non_striker_runs ?? 0} (${state.non_striker_balls ?? 0})`;
  }
  return null;
}

/** Who faces the next ball, as an event card tells of them. */
export const strikerNow = (state: LiveMatchState): ActiveEventSting["about"] => ({
  player_id: state.striker_id ?? null,
  name: state.striker_name,
  runs: state.striker_runs ?? 0,
  balls: state.striker_balls ?? 0,
  wickets: null,
  fours: state.striker_fours ?? 0,
  sixes: state.striker_sixes ?? 0,
});

const MILESTONE_TITLE: Record<number, string> = {
  50: "Fifty",
  100: "Hundred",
  150: "150",
  200: "Double hundred",
};

function wicketDetail(state: LiveMatchState, e: LiveEvent): string {
  const w = state.last_wicket?.player_id === e.player_id ? state.last_wicket : null;
  const how = w?.dismissal_type ? formatDismissalType(w.dismissal_type) : null;
  const bowler = w?.bowler_name ? `b ${w.bowler_name}` : null;
  const figures = e.runs !== null ? `${e.runs} (${e.balls ?? 0})` : null;
  return [figures, [how, bowler].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(" · ");
}

function stingFor(
  e: LiveEvent,
  state: LiveMatchState,
  id: string,
): { rule: AutoRuleId; sting: Omit<ActiveEventSting, "durationMs"> } | null {
  const name = e.name ?? undefined;
  switch (e.type) {
    case "four":
    case "six":
      return {
        rule: e.type === "four" ? "sting_four" : "sting_six",
        sting: {
          id,
          type: e.type,
          kind: e.type,
          title: e.type === "four" ? "Four" : "Six",
          about: e,
          subtitle: name,
          detail: batterFigures(state, e.player_id) ?? undefined,
        },
      };
    case "wicket":
      return {
        rule: "sting_wicket",
        sting: {
          id,
          type: "wicket",
          kind: "wicket",
          title: "Wicket",
          about: e,
          subtitle: name,
          detail: wicketDetail(state, e) || undefined,
        },
      };
    case "batter_milestone":
      return {
        rule: "batter_milestone",
        sting: {
          id,
          type: "milestone",
          kind: (e.value ?? 0) >= 100 ? "hundred" : "fifty",
          title: MILESTONE_TITLE[e.value ?? 0] ?? `${e.value}`,
          about: e,
          subtitle: name,
          detail: `${e.runs ?? e.value} (${e.balls ?? 0})`,
        },
      };
    case "bowler_milestone":
      return {
        rule: "bowler_milestone",
        sting: {
          id,
          type: "milestone",
          kind: e.value === 5 ? "five_for" : "three_for",
          title: e.value === 5 ? "Five wickets" : "Three wickets",
          about: e,
          subtitle: name,
          detail: `${e.wickets ?? e.value}-${e.runs ?? 0}`,
        },
      };
    case "free_hit":
      return {
        rule: "sting_free_hit",
        sting: {
          id,
          type: "free_hit",
          kind: "free_hit",
          title: "Free hit",
          about: strikerNow(state),
          subtitle: "No-ball called",
          detail: "Next delivery is a free hit",
        },
      };
    case "hat_trick":
      return {
        rule: "hat_trick",
        sting: {
          id,
          type: "milestone",
          kind: "hat_trick",
          title: "Hat-trick",
          about: e,
          subtitle: name,
          detail: `${e.wickets ?? 3}-${e.runs ?? 0}`,
        },
      };
    default:
      return null;
  }
}

/** "2-14 off 3 overs". */
const bowlingText = (
  f: Pick<LiveEvent, "wickets" | "runs" | "balls">,
  ballsPerOver: number,
) => `${f.wickets ?? 0}-${f.runs ?? 0} off ${oversWords(f.balls, ballsPerOver)}`;

function strapFor(
  e: LiveEvent,
  state: LiveMatchState,
  id: string,
  ballsPerOver: number,
): { rule: AutoRuleId; strap: Omit<ActiveLowerThirdStrap, "durationMs"> } | null {
  switch (e.type) {
    case "wicket":
      // Without a title the look says who and how from the live row.
      return state.last_wicket
        ? { rule: "batter_out", strap: { id, type: "last_wicket", title: "" } }
        : null;
    case "new_batter":
      return {
        rule: "new_batter",
        strap: {
          id,
          type: "new_batter",
          badge: "New batter",
          title: e.name ?? "New batter",
          subtitle:
            state.total_balls || state.total_runs
              ? `In at ${state.total_runs ?? 0}-${state.total_wickets ?? 0}`
              : "Opens the batting",
        },
      };
    case "new_bowler":
      return {
        rule: "new_bowler",
        strap: {
          id,
          type: "new_bowler",
          badge: "Bowling",
          title: e.name ?? "Bowler",
          // Their figures stand beside the name.
          subtitle: e.balls ? "Back into the attack" : "Into the attack",
        },
      };
    case "over_end": {
      const runs = e.runs ?? 0;
      const wkts = e.wickets ?? 0;
      const figures = e.bowling && bowlingText(e.bowling, ballsPerOver);
      return {
        rule: "over_end",
        strap: {
          id,
          type: "over_end",
          badge: `End of over ${e.number ?? ""}`.trim(),
          title: `${runs} ${runs === 1 ? "run" : "runs"}${wkts ? `, ${wkts} ${wkts === 1 ? "wicket" : "wickets"}` : ""}`,
          subtitle: [e.name, figures].filter(Boolean).join(" ") || undefined,
          // Without them none: the row has those of the next over.
          detail: e.over ?? "",
        },
      };
    }
    case "partnership_milestone":
      return {
        rule: "partnership_milestone",
        strap: {
          id,
          type: "partnership",
          badge: "Partnership",
          title: `${e.value} partnership`,
          subtitle: `${e.runs ?? e.value} runs off ${e.balls ?? 0} balls`,
        },
      };
    default:
      return null;
  }
}

const REPLAY_RULE: Partial<Record<LiveEvent["type"], AutoRuleId>> = {
  four: "replay_four",
  six: "replay_six",
  wicket: "replay_wicket",
};

/**
 * The graphics a new live row calls for under `rules`, in show order: event
 * cards one after another, then lower thirds, and the toss's card. Replays
 * start at once (the replay buffer is saved while the moment is still in it).
 * Overs are counted in the match's `ballsPerOver` (the live row does not
 * carry it). The last ball of an innings has only its event cards: the break
 * and the result come in their turn.
 */
export function autoGraphics(
  prev: LiveMatchState | null,
  next: LiveMatchState,
  rules?: Partial<Record<string, Partial<AutoRule>>> | null,
  ballsPerOver = 6,
): AutoGraphic[] {
  // The first row after (re)loading is history, not news.
  if (!prev || prev === next || sameMoment(prev, next)) return [];
  const r = resolveAutoRules(rules);
  const events = next.events ?? [];
  const types = new Set(events.map((e) => e.type));
  const tag = `${next.innings_number ?? 0}-${next.last_ball_seq ?? 0}-${next.total_balls ?? 0}`;
  const idOf = (type: string, i: number) => `auto-${type}-${tag}-${i}`;
  const out: AutoGraphic[] = [];
  let at = 0;
  /** One after another: when it comes, and for how long. */
  const timed = (rule: AutoRuleId): Timed => {
    const durationMs = r[rule].seconds * 1000;
    at += durationMs;
    return { rule, at: at - durationMs, durationMs };
  };

  for (const [i, e] of events.entries()) {
    // A hat-trick says more than the three-wicket haul it may complete.
    if (e.type === "bowler_milestone" && types.has("hat_trick")) continue;
    const s = stingFor(e, next, idOf(e.type, i));
    if (!s || !r[s.rule].on) continue;
    const time = timed(s.rule);
    out.push({ kind: "sting", ...time, sting: { ...s.sting, durationMs: time.durationMs } });
  }

  for (const e of events) {
    const rule = REPLAY_RULE[e.type];
    if (!rule || !r[rule].on) continue;
    out.push({
      kind: "replay",
      rule,
      at: 0,
      durationMs: r[rule].seconds * 1000,
      reason: e.type as "four" | "six" | "wicket",
    });
  }

  if (types.has("innings_end") || types.has("match_end")) return out;
  for (const [i, e] of events.entries()) {
    const s = strapFor(e, next, idOf(e.type, i), ballsPerOver);
    if (!s || !r[s.rule].on) continue;
    const time = timed(s.rule);
    out.push({ kind: "strap", ...time, strap: { ...s.strap, durationMs: time.durationMs }, who: e.player_id });
  }

  if (!prev.toss_winner_team_id && next.toss_winner_team_id && r.toss.on) {
    out.push({ kind: "card", ...timed("toss"), card: "toss" });
  }
  return out;
}
