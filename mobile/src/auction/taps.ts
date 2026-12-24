import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { bidRefusal, nextBidOf } from "~/lib/auction/rules";
import type { AuctionAction, AuctionRules, LiveDoc, LiveLast, LiveLot } from "~/lib/auction/types";
import { isPageHidden, onPageVisibility } from "~/lib/page-visibility";
import type { LiveAuction } from "./use-live-auction";

/**
 * The auctioneer's taps. In the hall somebody calls a bid every second, and no
 * answer is that quick: a tap shows at once, and waits in order behind those
 * before it. It keeps what it named, the team and the amount, and goes out only
 * if that still fits what has come back by then. If not, it and all behind it
 * are dropped, to be named (`missing`). No phone code: tested in
 * `src/lib/app-auction`.
 */

/** So many wait behind the one on its way. */
export const MOST = 3;
/** One that could not go out for this long is about a bid long past. */
export const KEEP_MS = 60_000;

export type PadAction = Extract<AuctionAction, { type: "bid" | "sell" | "unsold" | "undo" | "next" }>;
/** What takes the player off the block, or brings one up: "undo" does either. */
export type Ends = Exclude<PadAction["type"], "bid">;

/** How it stands: who is up, who holds the bid and at what. Not `up`: how it ended, which Undo would bring back. */
export interface Stand {
  up: boolean;
  seq: number | null;
  team_id: string | null;
  amount: number | null;
}

export interface Tap {
  action: PadAction;
  /** How it stood when it was made, with all before it counted: what it is about. */
  on: Stand;
  /** How it stands once it has counted. */
  to: Stand;
  at: number;
}

/** What the auctioneer has in hand. */
export interface Hand {
  /** In the order they were made. */
  taps: Tap[];
  /** The state (`rev`) the first of them went out against; null: it has not. */
  sent: number | null;
  /** The server took it; the change is not back yet. */
  taken: boolean;
  /** The jump somebody called: for the next bid and no other. */
  raised: number | null;
  /** How it stood, all taps counted, when last looked at. */
  stood: Stand;
  /** It came to that by a tap here. */
  own: boolean;
  /** What did not count, and why, until the next tap. */
  lost: { taps: Tap[]; why: string } | null;
  /** What no tap here did, to be felt: another one each time. */
  cue: { feel: "two" | "sold" | "dot" | "refused" } | null;
}

const NOBODY: Stand = { up: false, seq: null, team_id: null, amount: null };
const NONE = { taps: [], sent: null };

const same = (a: Stand, b: Stand): boolean => a.up === b.up && a.seq === b.seq && a.team_id === b.team_id && a.amount === b.amount;

function standOf(live: LiveDoc, lot: LiveLot | null, ends: Ends | null): Stand {
  if (ends === "next") return { ...NOBODY, up: true, seq: live.lots + 1 };
  // Back to the list, a player leaves nothing to take back.
  if (lot) return ends === "undo" ? NOBODY : { up: ends === null, seq: lot.seq, team_id: lot.team_id, amount: lot.amount };
  if (live.undo === null) return NOBODY;
  return { up: ends === "undo", seq: live.undo, team_id: live.last?.team_id ?? null, amount: live.last?.price ?? null };
}

/** The last bid taken back: `recent` holds more than can wait. */
function bidBack(lot: LiveLot): LiveLot {
  const recent = lot.recent.slice(0, -1);
  const before = recent[recent.length - 1];
  return { ...lot, bids: lot.bids - 1, team_id: before?.team_id ?? null, amount: before?.amount ?? null, recent };
}

export interface Comes {
  lot: LiveLot | null;
  ends: Ends | null;
  stand: Stand;
}

/** What the server has said with the taps on top: what the page shows. */
export function comesTo(live: LiveDoc, { taps, sent }: { taps: Pick<Tap, "action">[]; sent: number | null }): Comes {
  let { lot } = live;
  let ends: Ends | null = null;
  // Once the state has moved, the first is part of it, or will be refused.
  for (const { action } of sent !== null && sent !== live.rev ? taps.slice(1) : taps) {
    if (action.type === "bid") {
      const { team_id, amount } = action;
      lot = lot && { ...lot, bids: lot.bids + 1, team_id, amount, recent: [...lot.recent, { team_id, amount }] };
    } else if (action.type !== "undo") ends = action.type;
    else if (ends) ends = null;
    else if (lot?.bids) lot = bidBack(lot);
    else ends = "undo";
  }
  return { lot, ends, stand: standOf(live, lot, ends) };
}

/** Why a tap cannot be: for a bid the rules' own reason, for the rest who is on the block. */
function whyNot(rules: AuctionRules, live: LiveDoc, { lot, ends }: Comes, action: PadAction): string | null {
  if (action.type === "undo") {
    // Whether there is anything to take back then, only the answer says.
    if (ends === "undo" || ends === "next") return "wait";
    return lot || live.undo !== null ? null : "nothing_to_undo";
  }
  if (ends) return "wait";
  if (action.type === "next") return lot ? "lot_open" : live.status === "live" ? null : "not_live";
  if (!lot) return "no_lot";
  if (action.type === "sell") return lot.bids ? null : "no_bid";
  if (action.type === "unsold") return lot.bids ? "has_bids" : null;
  if (live.status !== "live") return "not_live";
  const team = live.teams.find((t) => t.id === action.team_id);
  return team ? bidRefusal(rules, lot, team, action.amount) : "unknown_team";
}

/** Whether a tap that waited may go out as it stands now. */
function fits(rules: AuctionRules, live: LiveDoc, { action, on }: Tap): boolean {
  const now = comesTo(live, NONE);
  if (whyNot(rules, live, now, action)) return false;
  if (action.type === "next") return true;
  if (action.type !== "bid") return same(now.stand, on);
  // A bid that came between and is lower is beaten all the same. But a price
  // that went down means that somebody corrects: that is for a person to judge.
  return now.stand.seq === on.seq && (now.stand.amount ?? 0) >= (on.amount ?? 0);
}

const waits = ({ taps, sent }: Hand): number => (sent === null ? taps.length : taps.length - 1);

/** With one more tap; or why it cannot be. */
export function add(rules: AuctionRules, live: LiveDoc, hand: Hand, action: PadAction, at: number): Hand | string {
  const { taps, sent } = hand;
  const now = comesTo(live, hand);
  const last = taps[taps.length - 1];
  const made = (list: Tap[]): Hand => ({ ...hand, taps: list, raised: null, own: true, lost: null, stood: comesTo(live, { taps: list, sent }).stand });
  // It has not gone out, so it only comes off again. An Undo that waits is not
  // meant by the next one, which takes back one bid more.
  if (action.type === "undo" && last && waits(hand) && (last.action.type !== "undo" || now.ends)) return made(taps.slice(0, -1));
  const why = whyNot(rules, live, now, action);
  if (why) return why;
  if (waits(hand) >= MOST) return "wait";
  return made([...taps, { action, on: now.stand, to: comesTo(live, { taps: [...taps, { action }], sent }).stand, at }]);
}

/** A jump somebody calls, for the next bid; null: the next step. */
export const raise = (hand: Hand, raised: number | null): Hand => ({ ...hand, raised, own: true });

/** What to name of what was dropped: not what is so all the same, and not a tap that was taken back. */
export function missing(stand: Stand, taps: Tap[]): Tap[] {
  const left: Tap[] = [];
  for (const tap of taps) {
    const before = left[left.length - 1];
    if (same(tap.to, stand)) left.length = 0;
    else if (tap.action.type === "undo" && before && before.action.type !== "undo") left.pop();
    else left.push(tap);
  }
  return left;
}

/** Without the taps from the one at `from` on. */
function drop(live: LiveDoc, hand: Hand, from: number, why: string): Hand {
  const lost = { taps: [...hand.taps.slice(from), ...(hand.lost?.taps ?? [])], why };
  const left = { ...hand, taps: hand.taps.slice(0, from), lost };
  const { stand } = comesTo(live, left);
  return { ...left, stood: stand, own: false, raised: null, cue: missing(stand, lost.taps).length ? { feel: "refused" } : hand.cue };
}

/** Sold or passed by the clock or on another screen. A bid from a phone, and all else, is worth a look. */
const feltAs = (was: Stand, is: Stand, last: LiveLast | null) =>
  is.up || is.seq !== was.seq ? ("two" as const) : last?.outcome === "sold" ? ("sold" as const) : ("dot" as const);

/** With what the server has said by now; the same hand where that changes nothing. */
export function seen(rules: AuctionRules, live: LiveDoc, hand: Hand): Hand {
  let next = hand;
  if (next.taken && next.sent !== live.rev) next = { ...next, taps: next.taps.slice(1), sent: null, taken: false };
  // Judged once nothing is on its way, and one at a time: each against the new state.
  const first = next.sent === null ? next.taps[0] : undefined;
  if (first && !fits(rules, live, first)) next = drop(live, next, 0, "moved");
  const { stand } = comesTo(live, next);
  const { stood } = next;
  if (!same(stand, stood)) {
    next = { ...next, stood: stand, own: false, raised: null, cue: stand.up || stood.up ? { feel: feltAs(stood, stand, live.last) } : next.cue };
  }
  if (next.lost && stand.up) {
    const { taps, why } = next.lost;
    // Of what was about somebody else, only an Undo that came too late still matters: it would have stopped this.
    const left = taps.filter(({ action, on }) => on.seq === stand.seq || (action.type === "undo" && !on.up && on.seq === stand.seq! - 1));
    // Those behind the first had not gone out, whatever became of it.
    if (left.length < taps.length) next = { ...next, lost: left.length ? { taps: left, why: left[0] === taps[0] ? why : "moved" } : null };
  }
  return next;
}

/** The server's word on the first of them: null, it took it; or why not. */
export function answered(live: LiveDoc, hand: Hand, why: string | null): Hand {
  if (why === null) return { ...hand, taken: true };
  // What else this page sends (a pause, the clock's end) was on its way: nothing went out.
  if (why === "busy") return { ...hand, sent: null };
  return drop(live, { ...hand, sent: null }, 0, why);
}

/** The app was left: what has not gone out by now would come minutes late. */
export function away(live: LiveDoc, hand: Hand): Hand {
  return waits(hand) ? drop(live, hand, hand.taps.length - waits(hand), "away") : hand;
}

export const emptyHand = (live: LiveDoc | null): Hand => ({
  ...NONE, taken: false, raised: null, stood: live ? comesTo(live, NONE).stand : NOBODY, own: false, lost: null, cue: null,
});

export interface Taps extends Hand, Comes {
  /** What a team's key bids; null: nobody is up. */
  asks: number | null;
  /** No more can wait. */
  full: boolean;
  /** False: it cannot be, and nothing is sent. */
  tap: (action: PadAction) => boolean;
  raise: (amount: number | null) => void;
}

/** The taps of the page it is in: kept while that is open, and the app in front. */
export function useTaps({ auction: { rules }, live, line, busy, send }: Pick<LiveAuction, "auction" | "live" | "line" | "busy" | "send">): Taps {
  const [kept, setKept] = useState(() => emptyHand(live));
  // As it is drawn, not after: the page never shows a tap on top of a state it no longer fits.
  const hand = live ? seen(rules, live, kept) : kept;
  if (hand !== kept) setKept(hand);

  // What the next tap finds: two may come before anything is drawn.
  const latest = useRef({ live, hand });
  useLayoutEffect(() => {
    latest.current = { live, hand };
  }, [live, hand]);
  const put = useCallback((change: (live: LiveDoc, hand: Hand) => Hand) => {
    const { live, hand } = latest.current;
    if (!live) return;
    latest.current = { live, hand: change(live, hand) };
    setKept(latest.current.hand);
  }, []);

  const first = hand.sent === null ? hand.taps[0] : undefined;
  useEffect(() => {
    const { taps, sent } = latest.current.hand;
    // Taken back in the moment before this ran, it does not go.
    if (!first || taps[0] !== first || sent !== null || busy || line === "none") return;
    if (Date.now() - first.at > KEEP_MS) return put((now, all) => drop(now, all, 0, "late"));
    put((now, all) => ({ ...all, sent: now.rev }));
    let why = "refused";
    // Not `quiet`: what was said of something older goes with it.
    void send(first.action, { refused: (code) => { why = code; } }).then((taken) => put((now, all) => answered(now, all, taken ? null : why)));
  }, [first, busy, line, send, put]);

  useEffect(() => onPageVisibility(() => isPageHidden() && put(away)), [put]);

  const tap = useCallback((action: PadAction) => {
    const { live, hand } = latest.current;
    const next = live && add(rules, live, hand, action, Date.now());
    if (!next || typeof next === "string") return false;
    put(() => next);
    return true;
  }, [rules, put]);

  const jump = useCallback((amount: number | null) => put((_, all) => raise(all, amount)), [put]);

  const comes = live ? comesTo(live, hand) : { lot: null, ends: null, stand: NOBODY };
  return { ...hand, ...comes, asks: comes.lot && (hand.raised ?? nextBidOf(rules, comes.lot)), full: waits(hand) >= MOST, tap, raise: jump };
}
