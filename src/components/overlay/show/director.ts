/**
 * The stream's director. One graphic at a time: an event card, a full picture
 * or a lower third. An event card always goes up, and what had come by itself
 * is over with it; the producer's own comes back after it. For the other two,
 * the producer's own first (`by-hand.ts`), then the moments of the match one
 * after another (`autoGraphics`), and between those the turns of the show
 * (`turns.ts`).
 *
 * Pure: {@link runShow} is told what there is and the server's time, and says
 * what is on air and when it has to be asked again. What it needs to know of
 * the time before (which row was the last, what still waits) is in `memory`.
 * The turns need none, so a page that opens in the middle joins them.
 */

import { autoGraphics, resolveAutoRules, type AutoGraphic, type AutoRuleId } from "../auto-graphics";
import type { StingKind } from "../packages/types";
import { stingFor } from "../stings";
import type {
  ActiveEventSting,
  ActiveLowerThirdStrap,
  BroadcastViewId,
  LiveMatchState,
  PresentationCardType,
} from "../types";
import {
  CLEARABLE_LAYERS,
  CUE_REPLAY_MS,
  pictureEndsAt,
  sceneOf,
  strapEndsAt,
  type OverlayCleared,
  type OverlayCue,
} from "~/lib/overlay-state";
import { announcedAt, byHandAt, hasData, isThird, LATE_MS, layersOf, WORTH_MS } from "./by-hand";
import { showPhaseOf } from "./phase";
import { overEndMsOf, turnsAround } from "./turns";
import type { Put, ShowInput, Turn } from "./types";

/** A line is seen for so long before it makes way for one that waits, */
const SEEN_MS = 4_000;
/** and does so a little before that one is too old: timers are late. */
const EARLY_MS = 1_000;
/** A full card is named so long before it comes: what it shows has to be read. */
const SOON_MS = 20_000;
/** With less than this left after an event card the producer's own is over too. */
const BACK_MS = 3_000;

/** The most telling first. */
const TELLING: readonly StingKind[] = [
  "wicket",
  "hat_trick",
  "hundred",
  "five_for",
  "fifty",
  "three_for",
  "six",
  "four",
  "free_hit",
];

/** A replay the rules ask for (`obs-bridge.ts` plays it). */
export type ReplayRequest = Extract<AutoGraphic, { kind: "replay" }>;

/** What a moment brought and waits for its place. */
interface Waits {
  rule: AutoRuleId;
  ms: number;
  /** When the row came it is about, and which ball that was. */
  came: number;
  ball: number;
  /** From then on it is no news any more. */
  late: number;
}
type WaitingCard = Waits & { sting: ActiveEventSting };
/** A lower third, or the toss's card. */
type WaitingLine = Waits & { id: string; put: Put; who?: string | null };

export interface ShowMemory {
  state: LiveMatchState;
  /** Whether a plan could be made: until then a turn that is on is joined. */
  planned: boolean;
  cleared: OverlayCleared;
  /** The producer's event card seen last, and the one played last. */
  cue: string | null;
  played: OverlayCue | null;
  cards: WaitingCard[];
  lines: WaitingLine[];
  /** On air. `rule` null: the producer's own event card. */
  sting: { sting: ActiveEventSting; rule: AutoRuleId | null; until: number } | null;
  /** When the latest event card is over, or was. */
  clear: number;
  third: Turn | null;
  full: Turn | null;
  /** The last turn of the show that went up: it does not come back. */
  turn: string | null;
  /** The turn whose time it is, and since when this page knows it: late, after a while without a signal. */
  due: { id: string; since: number } | null;
}

export interface ShowOnAir {
  sting: ActiveEventSting | null;
  strap: ActiveLowerThirdStrap | null;
  card: PresentationCardType;
  view: BroadcastViewId | null;
  /** What of it came by itself, by which rule, and when it goes (server time, ms). */
  automatic: Array<{ lane: "sting" | "third" | "full"; rule: AutoRuleId; until: number }>;
  /** The card that comes next, a little before it does: by itself, or the producer's own after an event card. */
  soon: { view: BroadcastViewId | null; card: PresentationCardType } | null;
}

export interface ShowStep {
  memory: ShowMemory;
  onAir: ShowOnAir;
  /** Replays to start now. */
  replays: ReplayRequest[];
  /** Server time (ms) to ask again; null: only when something changes. */
  next: number | null;
}

const nothing = () => ({ cards: [], lines: [], sting: null, third: null, full: null });
/** What came by itself is off, and nothing waits. */
export const withNothingUp = (memory: ShowMemory): ShowMemory => ({ ...memory, ...nothing() });

export const NOTHING_ON_AIR: ShowOnAir = { sting: null, strap: null, card: "none", view: null, automatic: [], soon: null };

export function runShow(before: ShowMemory | null, input: ShowInput, now: number): ShowStep {
  const { state, doc } = input;
  const show: ShowMemory = {
    ...(before ?? { ...nothing(), clear: -Infinity, played: null, turn: null, due: null }),
    state,
    planned: !!state.updated_at && input.snapshots !== undefined,
    cleared: doc?.cleared ?? {},
    cue: doc?.cue?.id ?? null,
  };
  let replays: ReplayRequest[] = [];
  let plan: Turn[] = [];
  if (sceneOf({}, doc?.scene).hold !== null) {
    // While the score is held nothing plays, and nothing is kept for afterwards.
    Object.assign(show, nothing());
    endCard(show, now);
  } else {
    if (before) takeOff(show, before.cleared);
    dropWhatIsOff(show, input);
    if (before && before.state !== state) replays = hearNews(show, before.state, input, now);
    playCue(show, before, input, now);
    plan = turnsAround(input, now);
    goOn(show, plan, input, now, !before?.planned);
  }
  return { memory: show, onAir: onAirOf(show, input, now, plan), replays, next: nextOf(show, input, now, plan) };
}

// ---- what takes a graphic off ----------------------------------------------------

/** Clear, Take off, Back to score bug: also what came by itself, and what waits for that place. */
function takeOff(show: ShowMemory, before: OverlayCleared) {
  const off = new Set(CLEARABLE_LAYERS.filter((layer) => show.cleared[layer] !== before[layer]));
  const goes = ({ put }: { put: Put }) => layersOf(put).some((layer) => off.has(layer));
  if (off.has("sting")) {
    show.sting = null;
    show.cards = [];
  }
  if (show.third && goes(show.third)) show.third = null;
  if (show.full && goes(show.full)) show.full = null;
  show.lines = show.lines.filter((line) => !goes(line));
}

function dropWhatIsOff(show: ShowMemory, { doc }: ShowInput) {
  const rules = resolveAutoRules(doc?.auto);
  const on = ({ rule }: { rule: AutoRuleId | null }) => !rule || rules[rule].on;
  if (show.sting && !on(show.sting)) show.sting = null;
  if (show.third && !on(show.third)) show.third = null;
  if (show.full && !on(show.full)) show.full = null;
  show.cards = show.cards.filter(on);
  show.lines = show.lines.filter(on);
}

// ---- moments ---------------------------------------------------------------------

/** How far a match is, in balls: an undo goes back. */
const ballOf = (s: LiveMatchState) => (s.innings_number ?? 0) * 100_000 + (s.last_ball_seq ?? 0);

/** What a new row brings joins those that wait; its replays start at once. */
function hearNews(show: ShowMemory, before: LiveMatchState, input: ShowInput, now: number): ReplayRequest[] {
  const { state, doc, delayMs, ballsPerOver } = input;
  const ball = ballOf(state);
  if (ball < ballOf(before)) {
    // An undo: what the ball brought is not true.
    Object.assign(show, nothing(), { sting: show.sting?.rule ? null : show.sting });
  } else if (ball > ballOf(before)) {
    // The match has gone on: the free hit is bowled, and only who is out is still worth a line.
    show.cards = show.cards.filter(({ rule }) => rule !== "sting_free_hit");
    show.lines = show.lines.filter(({ rule }) => rule === "batter_out");
  } else if ((state.last_change_at ?? null) !== (before.last_change_at ?? null)) {
    // The ball was put right: what was said of it may not be so. The other lines say what the row says.
    const said = ({ rule }: { rule: AutoRuleId }) => rule === "over_end" || rule === "partnership_milestone";
    if (show.sting?.rule) show.sting = null;
    if (show.third && said(show.third)) show.third = null;
    show.cards = [];
    show.lines = show.lines.filter((line) => !said(line));
  }

  const came = Math.min(now, state.updated_at ? Date.parse(state.updated_at) + delayMs : now);
  if (now - came >= LATE_MS) return [];
  const news = autoGraphics(before, state, doc?.auto, ballsPerOver);
  if (news.some(({ rule }) => rule === "batter_out")) {
    // The line speaks of the last wicket: the one before has had its time.
    show.lines = show.lines.filter(({ rule }) => rule !== "batter_out");
    if (show.third?.rule === "batter_out") show.third = null;
  }
  const replays: ReplayRequest[] = [];
  for (const item of news) {
    const { rule, durationMs } = item;
    const waits = { rule, ms: durationMs, came, ball, late: came + LATE_MS };
    if (item.kind === "replay") replays.push(item);
    else if (item.kind === "sting") show.cards.push({ ...waits, sting: item.sting });
    else if (item.kind === "card") show.lines.push({ ...waits, id: `toss-${came}`, put: { kind: "card", card: item.card } });
    else {
      // In front of a full card the end of an over is short.
      if (rule === "over_end") waits.ms = Math.min(durationMs, overEndMsOf(input, now));
      // Who is out comes after the wicket's own cards, however many.
      if (rule === "batter_out") waits.late += item.at;
      // Its time is kept here: the look does not count it again.
      show.lines.push({ ...waits, id: item.strap.id, put: { kind: "strap", strap: { ...item.strap, durationMs: -1 } }, who: item.who });
    }
  }
  keepTheMostTelling(show);
  return replays;
}

/** Several balls at once (a phone that was without a signal): one event card for all that wait. */
function keepTheMostTelling(show: ShowMemory) {
  if (new Set(show.cards.map(({ ball }) => ball)).size < 2) return;
  const rank = ({ sting }: WaitingCard) => TELLING.indexOf(sting.kind ?? "free_hit");
  // Of two alike the newer one.
  show.cards = [show.cards.reduce((a, b) => (rank(b) <= rank(a) ? b : a))];
}

/** The producer's event card goes on air at once, and the ball's own is not played beside it. */
function playCue(show: ShowMemory, before: ShowMemory | null, { state, doc, delayMs }: ShowInput, now: number) {
  const cue = doc?.cue;
  if (cue && cue.id !== before?.cue && now - cue.at <= CUE_REPLAY_MS) {
    show.played = cue;
    if (show.sting?.sting.type !== cue.kind) {
      const sting = stingFor(cue.kind, state, cue.id);
      putUpCard(show, sting, null, now + sting.durationMs);
    }
  }
  const { played } = show;
  if (!played) return;
  show.cards = show.cards.filter(
    ({ sting, came }) => sting.type !== played.kind || Math.abs(came - delayMs - played.at) > CUE_REPLAY_MS,
  );
}

// ---- who has which place ---------------------------------------------------------

/** What had come by itself is over with an event card. */
function putUpCard(show: ShowMemory, sting: ActiveEventSting, rule: AutoRuleId | null, until: number) {
  Object.assign(show, { sting: { sting, rule, until }, clear: until, third: null, full: null });
}

/** At its end, or taken off before that. */
function endCard(show: ShowMemory, now: number) {
  show.sting = null;
  show.clear = Math.min(show.clear, now);
}

/** What the producer has up; under an event card what comes back of it. */
const handAt = ({ clear }: ShowMemory, input: ShowInput, now: number) => byHandAt(input, Math.max(now, clear + BACK_MS));

/** `join`: the page has just come, and a turn that is on goes on here. */
function goOn(show: ShowMemory, plan: Turn[], input: ShowInput, now: number, join: boolean) {
  if (!show.sting || now >= show.sting.until) endCard(show, now);
  const due = plan.find((turn) => turn.from <= now && now < turn.until);
  if (due?.id !== show.due?.id) show.due = due ? { id: due.id, since: now } : null;
  const hand = handAt(show, input, now);
  const byHand = !!hand.full || !!hand.third;

  leave(show, due, input, now, byHand);
  if (!show.sting && show.cards.length) {
    const [{ sting, rule, ms }, ...rest] = show.cards as [WaitingCard, ...WaitingCard[]];
    putUpCard(show, sting, rule, now + ms);
    show.cards = rest;
  }
  // Nothing begins under an event card.
  if (show.sting) return;
  if (!byHand) putUpLine(show, now);
  if (due && due.id !== show.turn && !show.third && !show.full) {
    const intime = now - show.due!.since <= LATE_MS && due.until - now >= WORTH_MS;
    if (!intime && !join) return;
    show.turn = due.id;
    show[isThird(due.put) ? "third" : "full"] = { ...due, who: placesOf(due.put, input.state)?.[0] };
  }
}

/** Those the live row has where a line takes its name from. */
function placesOf(put: Put, s: LiveMatchState): Array<string | null | undefined> | null {
  switch (put.kind === "strap" ? put.strap.type : put.kind === "view" ? put.view : null) {
    case "last_wicket":
      return [s.last_wicket?.player_id];
    case "new_batter":
      return [s.striker_id, s.non_striker_id];
    case "16":
      return [s.striker_id];
    case "17":
      return [s.non_striker_id];
    case "new_bowler":
    case "18":
      return [s.bowler_id];
    default:
      return null;
  }
}

/** A name put right, a wicket undone, the strike changed: the line would speak of somebody else. */
const speaksOf = ({ put, who }: { put: Put; who?: string | null }, state: LiveMatchState) =>
  !who || (placesOf(put, state)?.includes(who) ?? true);

/** Off goes what has had its time, or its reason. */
function leave(show: ShowMemory, due: Turn | undefined, input: ShowInput, now: number, byHand: boolean) {
  const { third, full } = show;
  const pre = showPhaseOf(input.state, announcedAt(input) !== null) === "pre";
  // A line that is up finishes, whatever the plan is by then.
  if (third && (byHand || now >= third.until || !hasData(third.put, input) || !speaksOf(third, input.state))) {
    show.third = null;
  }
  if (full && full.rule !== "toss") show.full = due?.id === full.id ? due : null;
  // The toss's card is no turn. Once the players are out it goes.
  else if (byHand || (full && now >= full.until) || !pre) show.full = null;
  show.cards = show.cards.filter(({ late }) => now < late);
  show.lines = show.lines.filter(
    (line) =>
      now < line.late && hasData(line.put, input) && speaksOf(line, input.state) && (pre || line.rule !== "toss"),
  );
}

/** Who is out goes before everything else. */
const nextLine = ({ lines }: ShowMemory) => lines.find(({ rule }) => rule === "batter_out") ?? lines[0];

/** When what is up goes for the line that waits: at its end, unless that would be too late. */
function makesWayAt(up: Turn, { rule, late }: WaitingLine): number {
  if (rule === "batter_out") return -Infinity;
  // A break's line comes round again and again; the openers come once, and are two.
  if (up.rule === "break_cards") return up.from + SEEN_MS;
  return up.until <= late - EARLY_MS ? up.until : Math.max(up.from + SEEN_MS, late - EARLY_MS);
}

function putUpLine(show: ShowMemory, now: number) {
  const line = nextLine(show);
  const up = show.third ?? show.full;
  if (!line || (up && now < makesWayAt(up, line))) return;
  const { id, rule, put, ms, who } = line;
  const turn = { id, rule, put, who, from: now, until: now + ms };
  show.third = isThird(put) ? turn : null;
  show.full = isThird(put) ? null : turn;
  show.lines = show.lines.filter((l) => l !== line);
}

// ---- the answer ------------------------------------------------------------------

const pictureOf = (put: Put | null | undefined) => ({
  card: put?.kind === "card" ? put.card : ("none" as const),
  view: put?.kind === "view" ? put.view : null,
});

function onAirOf(show: ShowMemory, input: ShowInput, now: number, plan: Turn[]): ShowOnAir {
  const { sting, third, full, turn } = show;
  const hand = handAt(show, input, now);
  // An event card has the picture to itself.
  const put = sting ? null : (hand.full ?? full?.put ?? hand.third ?? third?.put);
  const automatic: ShowOnAir["automatic"] = [];
  if (sting?.rule) automatic.push({ lane: "sting", rule: sting.rule, until: sting.until });
  if (third) automatic.push({ lane: "third", rule: third.rule, until: third.until });
  if (full) automatic.push({ lane: "full", rule: full.rule, until: full.until });
  const back = sting && (hand.full ?? hand.third);
  const soon =
    back && back.kind !== "strap"
      ? back
      : plan.find((t) => !isThird(t.put) && t.id !== turn && now < t.until && t.from <= now + SOON_MS)?.put;
  return {
    sting: sting?.sting ?? null,
    // Another id is another line, though its words are the same.
    strap: put?.kind !== "strap" ? null : third ? { ...put.strap, id: third.id } : put.strap,
    ...pictureOf(put),
    automatic,
    soon: soon ? pictureOf(soon) : null,
  };
}

function nextOf(show: ShowMemory, { doc }: ShowInput, now: number, plan: Turn[]): number | null {
  const line = nextLine(show);
  const up = show.third ?? show.full;
  const times = [
    show.sting?.until,
    up?.until,
    up && line && makesWayAt(up, line),
    pictureEndsAt(sceneOf({}, doc?.scene)),
    strapEndsAt(doc),
    ...plan.flatMap((turn) => [turn.from - SOON_MS, turn.from, turn.until]),
  ];
  const next = Math.min(...times.filter((at): at is number => typeof at === "number" && at > now));
  return Number.isFinite(next) ? next : null;
}
