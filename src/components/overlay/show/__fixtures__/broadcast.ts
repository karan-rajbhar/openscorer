/**
 * A match on a stream that runs by itself, on as many pages as one likes: the
 * rows come from the functions the app scores with (`real-match.ts`), their
 * pace and the producer are made up. After every step {@link Terms} asks
 * whether the terms of the show hold, and whether the pages agree.
 */

import {
  autoRulesIn,
  sceneAt,
  sceneOf,
  strapOnAir,
  type AutoRules,
  type OverlayCommandInput,
} from "~/lib/overlay-state";
import type { ActiveLowerThirdStrap, OverlaySnapshots } from "../../types";
import { announcedAt, hasData, isThird } from "../by-hand";
import { showPhaseOf } from "../phase";
import type { Put } from "../types";
import { RealMatch, timed, type Delivery, type MatchRow } from "./real-match";
import { inputOf, Stream } from "./stream";

export const NOW = 1_800_000_000_000;
const S = 1000;
const TABLES: OverlaySnapshots = {
  pointsTable: { title: "Cup", rows: [{ team: "Alpha", played: 1, won: 1, lost: 0, points: 2 }] },
  leaderboard: { title: "Most runs", metric: "Runs", rows: [{ name: "Player A1", value: 90 }] },
  mostWickets: { title: "Most wickets", metric: "Wickets", rows: [{ name: "Player B7", value: 5 }] },
  nextFixture: { team1: "Alpha", team2: "Delta" },
};

/** The same numbers every time (mulberry32). */
export function dice(seed: number) {
  let a = seed;
  const roll = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    between: (lo: number, hi: number) => lo + roll() * (hi - lo),
    chance: (p: number) => roll() < p,
    of: <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)]!,
  };
}
export type Dice = ReturnType<typeof dice>;

// ---- the terms -------------------------------------------------------------------

const putsOf = ({ card, view, strap }: Stream["onAir"]): Put[] => [
  ...(card !== "none" ? [{ kind: "card" as const, card }] : []),
  ...(view ? [{ kind: "view" as const, view }] : []),
  ...(strap ? [{ kind: "strap" as const, strap }] : []),
];

const nameOf = (put: Put) => (put.kind === "strap" ? put.strap.id : JSON.stringify(put));

/** Watches one page: called whenever something is decided there. */
export class Terms {
  /** What was on air after every step, and only where that changed. */
  private readonly log: string[] = [];
  readonly changes: string[] = [];
  private words = "";
  private seen: string[] = [];
  /** When the last event card went, what was there by itself, and what of that such a card ended. */
  private clear = -Infinity;
  private stung = false;
  private shown: { what: string; until: number } | null = null;
  private ended: { what: string; until: number } | null = null;
  private up: Partial<Record<string, { what: string; since: number; own: boolean }>> = {};
  runs = 0;

  constructor(
    /** When each moment happened, by the id its graphic has. */
    private readonly came: ReadonlyMap<string, number>,
    private joins = false,
  ) {}

  private must(ok: boolean, term: string) {
    if (!ok) throw new Error(`${term}\n${this.last}`);
  }
  get last() {
    return this.log.slice(-14).join("\n");
  }

  watch = (s: Stream, byTime: boolean) => {
    this.runs += 1;
    const { onAir, input, now } = s;
    const { state } = input;
    const at = `${((now - NOW) / S).toFixed(1)} ${state.innings_number ?? 0}:${state.total_balls ?? 0}`;
    this.log.push(`${at} ${byTime ? "" : "(told) "}${s.words}`);
    if (s.words !== this.words) this.changes.push(`${at} ${s.words}`);
    this.words = s.words;
    // What an event card leaves less than three seconds of is over.
    if (!onAir.sting && this.stung) this.clear = now;
    this.stung = !!onAir.sting;
    const then = Math.max(now, this.clear + 3 * S);
    const scene = sceneAt(sceneOf({}, input.doc?.scene), then);
    const puts = putsOf(onAir);
    const { third, full } = Object.fromEntries(onAir.automatic.map((a) => [a.lane, a]));

    this.must(puts.length <= 1, "one picture, or one lower third");
    this.must(puts.every((put) => hasData(put, input)), "nothing empty");
    const rules = autoRulesIn(input.doc);
    this.must(onAir.automatic.every((a) => rules[a.rule]!.on && a.until > now), "what a rule says is off never shows");
    this.must(!scene.hold || (!onAir.automatic.length && !onAir.sting), "nothing plays while the score is held");
    if (onAir.sting) this.must(!puts.length && !third && !full, "an event card has the picture to itself");
    else this.byHandWins(s, scene, strapOnAir(input.doc, then), puts, !!third, !!full);
    this.nothingComesBack(s, puts, third ?? full);

    const announced = announcedAt(input) !== null;
    if (full && showPhaseOf(state, announced) === "play") {
      const since = now - Date.parse(state.last_change_at!) - input.delayMs;
      this.must(!state.bowler_id && !state.this_over_balls, "no full card with a ball in play");
      this.must(since < 16 * S, "no full card later than 16 s after the ball");
      this.must(state.total_balls! < (state.overs_per_innings! - 2) * 6, "no full card in the last two overs");
    }
    this.nothingOld(s);
    this.nothingFlickers(s, byTime);
  };

  private byHandWins({ onAir, input }: Stream, scene: ReturnType<typeof sceneAt>, stored: ActiveLowerThirdStrap | null, puts: Put[], third: boolean, full: boolean) {
    const strap = stored && hasData({ kind: "strap", strap: stored }, input) ? stored : null;
    const card: Put | null =
      scene.card !== "none" ? { kind: "card", card: scene.card } : scene.view ? { kind: "view", view: scene.view } : null;
    const hand = card && hasData(card, input) ? card : null;
    if (hand && !isThird(hand)) {
      this.must(!third && !full && JSON.stringify(puts) === JSON.stringify([hand]), "the producer's card stays");
    } else if (hand || strap) {
      this.must(!third, "the producer's lower third stays");
      this.must(!full || announcedAt(input) !== null, "no card over the producer's lower third");
      this.must(full || !strap || onAir.strap?.id === strap.id, "the producer's lower third is seen");
    } else {
      this.must(!puts.length || third || full, "what is over stays away");
    }
  }

  private nothingComesBack({ onAir, now }: Stream, puts: Put[], up: { until: number } | undefined) {
    if (onAir.sting) this.ended = this.shown ?? this.ended;
    this.shown = up ? { what: puts.map(nameOf).join(), until: up.until } : null;
    const { shown, ended } = this;
    this.must(!shown || shown.what !== ended?.what || now >= ended.until, "what an event card ended does not come back");
  }

  private nothingOld({ onAir, input, now }: Stream) {
    const ids = [onAir.sting?.id, onAir.strap?.id].filter((id): id is string => !!id?.startsWith("auto-"));
    const { sting_wicket, hat_trick, bowler_milestone } = autoRulesIn(input.doc);
    // Who is out waits for the wicket's own cards.
    const cards = sting_wicket!.seconds + Math.max(hat_trick!.seconds, bowler_milestone!.seconds);
    for (const id of ids) {
      const wait = 10 + (id === onAir.strap?.id && onAir.strap.type === "last_wicket" ? cards : 0);
      const came = this.came.get(id);
      this.must(this.seen.includes(id) || (came !== undefined && now - came <= wait * S), "nothing old comes up");
    }
    this.seen = ids;
  }

  private nothingFlickers({ onAir, now }: Stream, byTime: boolean) {
    const lanes = onAir.automatic.map((a) => a.lane);
    const places = {
      sting: { what: onAir.sting?.id ?? "", own: !lanes.includes("sting") },
      picture: {
        what: putsOf(onAir).map(nameOf).join(),
        own: !lanes.includes("third") && !lanes.includes("full"),
      },
    };
    for (const [place, { what, own }] of Object.entries(places)) {
      const up = this.up[place];
      if (up?.what === what) continue;
      // What the producer puts up may be as short as they like; a page may join a card at its end.
      this.must(!up?.what || up.own || !byTime || this.joins || now - up.since >= 4 * S, "what comes up is seen");
      this.up[place] = { what, since: now, own };
      if (up) this.joins = false;
    }
  }
}

// ---- a match on several pages ----------------------------------------------------

/** Two pages have the same on air once the younger is so old: moments from before it are over. */
const SETTLED_MS = 60_000;

export class Broadcast {
  readonly pages: Array<{ page: Stream; opened: number; terms: Terms }> = [];
  private readonly at: number[] = [];
  private readonly came = new Map<string, number>();

  constructor(
    private readonly rows: readonly MatchRow[],
    auto?: AutoRules,
    private readonly delayMs = 0,
  ) {
    this.at.push(NOW - delayMs);
    const { state, match } = this.row();
    const terms = new Terms(this.came);
    const page = new Stream(inputOf(state, { match, snapshots: TABLES, delayMs }), NOW, terms.watch);
    this.pages.push({ page, opened: -Infinity, terms });
    if (auto) this.send({ type: "SET_AUTO", auto });
  }

  private row = () => timed(this.rows[this.at.length - 1]!, this.at);
  get page() {
    return this.pages[0]!.page;
  }
  /** Every change of what is on air, as "1234.0 1:42 view:2". */
  get changes() {
    return this.pages[0]!.terms.changes;
  }
  get left() {
    return this.rows.length - this.at.length;
  }
  get state() {
    return this.page.input.state;
  }

  wait(seconds: number) {
    const end = this.page.now + Math.round(seconds * S);
    while (this.page.now < end) {
      const at = Math.min(this.page.now + S, end);
      for (const { page } of this.pages) page.until(at);
      this.agree();
    }
  }

  private agree() {
    for (const { page, opened, terms } of this.pages) {
      if (page.now - opened < SETTLED_MS || page.words === this.page.words) continue;
      throw new Error(`two pages differ\n${this.pages[0]!.terms.last}\n---\n${terms.last}`);
    }
  }

  send = (cmd: OverlayCommandInput) => this.pages.forEach(({ page }) => page.send(cmd));

  /** The next row, `gap` seconds after what was before. */
  next(gap: number) {
    this.wait(gap);
    this.at.push(this.page.now - this.delayMs);
    const change = this.row();
    const { state } = change;
    const tag = `${state.innings_number ?? 0}-${state.last_ball_seq ?? 0}-${state.total_balls ?? 0}`;
    state.events?.forEach((e, i) => this.came.set(`auto-${e.type}-${tag}-${i}`, this.page.now));
    for (const { page } of this.pages) page.set(change);
  }

  /** Another page on the same match, opened now. */
  open() {
    const terms = new Terms(this.came, true);
    const page = this.page.reloaded(terms.watch);
    this.pages.push({ page, opened: page.now, terms });
    return page;
  }

  /** Plays the rows with a scorer's pace. */
  play(until: (b: Broadcast) => boolean = () => false, pace: (b: Broadcast) => number = usual) {
    while (this.left > 0 && !until(this)) this.next(pace(this));
  }
}

/** Half a minute from ball to ball, the next bowler after twenty seconds, ten minutes between the innings. */
export function usual({ state }: Broadcast): number {
  if (state.status === "scheduled") return 900;
  if (!state.total_balls && !state.striker_id) return (state.innings_number ?? 1) > 1 ? 600 : 300;
  if (!state.bowler_id || !state.striker_id) return 20;
  return state.status === "completed" ? 300 : 32;
}

const RUNS = [0, 1, 0, 2, 1, 4, 0, 1, 6, 0, 1, 1];

/** Twenty overs a side: a wicket off an over's last ball, a hat-trick, an undone wicket, a chase won early. */
export async function t20(): Promise<MatchRow[]> {
  const m = new RealMatch(20);
  await m.scheduled();
  await m.toss();
  const bowled: Delivery = { wicket: "bowled" };
  const special: Record<number, Delivery> = { 23: bowled, 48: bowled, 49: bowled, 50: bowled, 60: { wide: true }, 61: { noBall: true } };
  for (let n = 0; !m.over; n += 1) {
    if (n === 70) {
      await m.next_ball(bowled);
      await m.undo();
    }
    const first = m.now.innings_number === 1;
    await m.next_ball((first && special[n]) || { runs: RUNS[(n * (first ? 1 : 7) + 5) % RUNS.length]! });
  }
  await m.playerOfTheMatch();
  return m.rows;
}

/** A short match as it may come: wickets, extras, undone balls, a squad put right. */
export async function anyMatch(d: Dice, overs: number): Promise<MatchRow[]> {
  const m = new RealMatch(overs);
  await m.scheduled();
  await m.toss();
  while (!m.over) {
    if (d.chance(0.04)) await m.squad();
    if (d.chance(0.05) && m.now.last_ball_seq) await m.undo();
    await m.next_ball({
      runs: d.of(RUNS),
      ...(d.chance(0.12) && { runs: 0, wicket: d.of(["bowled", "caught", "run_out"] as const) }),
      ...(d.chance(0.05) && { wide: true, runs: 0, wicket: undefined }),
    });
  }
  if (d.chance(0.7)) await m.playerOfTheMatch();
  return m.rows;
}
