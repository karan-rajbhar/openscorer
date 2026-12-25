/**
 * The undo (`entryFromDocs`) and the corrections (`predictAction`) the phone
 * works out itself against the server's.
 *
 * Random matches go through the real engine. After every step an undo and a
 * correction are worked out from exactly what the scoring screen gets when it
 * is opened (`getScoringState`), and compared with the documents, and with the
 * screen, after the engine's own; then once more on top of themselves.
 * Left out of the comparison: `updated_at` (when a document was written) and
 * the engine's own fields, which the screen never gets.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const server: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => server.client,
}));

import { getScoringState } from "~/app/matches/queries";
import { oversToCorrect } from "~/app/matches/[id]/score/fix-mistake";
import { withCorrections } from "~/app/matches/[id]/score/saving/corrections";
import type { QueuedAction } from "~/lib/offline-queue";
import { battedOnAfter } from "~/lib/scoring-correction";
import { foldPending, type ScreenState } from "~/lib/scoring-prediction";
import { entryFromDocs } from "~/lib/scoring-undo";
import { MemoryDataSource } from "../datasource";
import { DbQueryError } from "../query-builder";
import {
  awardPenaltyRuns,
  correctOverBowler,
  reassignOverBowler,
  recordBall,
  replaceBatter,
  retireBatter,
  setCurrentBatsmen,
  setCurrentBowler,
  startSuperOver,
  swapBatters,
  undoLastBall,
  updateBall,
} from "../rpc/scoring";
import {
  ballLogOf,
  INNINGS_INTERNAL_FIELDS,
  replaceDeep,
  type LastBall,
  type OversRow,
} from "../scorecard";
import { serverClientFor } from "../server-client";
import type { InningsRow, MatchesRow } from "../types";
import { A, B, syntheticTables, type Seed } from "./__fixtures__/golden";
import { stage2Driver } from "./__fixtures__/stage2";
import { docsBeforeLast } from "./undo-docs";

/** The screen asks for its match by a UUID. */
const M = "11111111-1111-4111-8111-111111111111";
const NAMES = new Map(
  [...A, ...B].map((id) => [id, { id, full_name: `Player ${id.toUpperCase()}` }]),
);

type Innings = InningsRow & { id: string };
type Screen = ScreenState<
  { id: string; status: string; innings?: Array<{ id: string; innings_number: number }> },
  { id: string }
>;

const matchOf = (ds: MemoryDataSource) =>
  ds.all("matches")[0] as unknown as MatchesRow;
const inningsOf = (ds: MemoryDataSource) =>
  (ds.all("innings") as unknown as Innings[]).find(
    (i) => i.innings_number === matchOf(ds).current_innings,
  )!;
const oversOf = (ds: MemoryDataSource) =>
  (ds.all("overs") as unknown as OversRow[])
    .filter((o) => o.innings_id === inningsOf(ds).id)
    .sort((a, b) => a.over_number - b.over_number);

/** What the scoring screen gets when it is opened on `ds`. */
async function screenOf(ds: MemoryDataSource): Promise<Screen> {
  server.client = serverClientFor({ ds, db: null, getUser: async () => null });
  const state = (await getScoringState(M)) as unknown as {
    data: Screen["snapshot"];
    base: Screen["base"];
  };
  return { snapshot: state.data, base: state.base };
}

const LEFT_OUT = new Set<string>(["updated_at", ...INNINGS_INTERNAL_FIELDS]);
const compared = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (k, v) => (LEFT_OUT.has(k) ? undefined : v)));

const copyOf = (ds: MemoryDataSource) =>
  new MemoryDataSource(
    Object.fromEntries(
      ["users", "teams", "team_players", "matches", "innings", "overs"].map(
        (table) => [table, ds.all(table)],
      ),
    ),
  );

/** What the undo takes back. */
function kindOf(screen: Screen, last: LastBall | null | undefined): string {
  if (screen.snapshot.match.status !== "live") return "the match's last ball";
  if (!last) return "the last innings' last ball";
  if (last.penalty_team_id) return "runs to the fielding side";
  const alone = last.alone ? "alone: " : "";
  const both = Boolean(last.batsman_id && last.non_striker_id);
  if (last.extra_type === "penalty" || last.extra_type === "bonus") {
    return both || alone ? `${alone}runs to the batting side` : "runs with an end empty";
  }
  if (!last.bowler_id) {
    return both || alone ? `${alone}retirement` : "retirement with an end empty";
  }
  return alone + (last.is_wicket ? "wicket" : (last.extra_type ?? "runs"));
}

/** Random numbers that repeat (mulberry32), so a failure can be run again. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Picks by random numbers from `seed`. */
function picks(seed: number) {
  const next = random(seed);
  const chance = (p: number) => next() < p;
  const any = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
  return { chance, any };
}

/** A delivery as the pad or Edit ball can enter it. */
function event(
  { chance, any }: ReturnType<typeof picks>,
  striker: string,
  nonStriker: string | null,
  fielders: string[],
  outs = 0.15,
) {
  const extra = any([null, null, null, null, "wide", "no_ball", "bye", "leg_bye"]);
  const byes = extra === "no_ball" && chance(0.4) ? any(["bye", "leg_bye"]) : null;
  const out = chance(outs)
    ? extra
      ? "run_out"
      : any(["bowled", "caught", "lbw", "stumped", "run_out", "run_out", "hit_wicket", "obstructing", "retired_hurt"])
    : null;
  const ran = any([0, 0, 0, 1, 1, 2, 3, 4, 6]);
  return {
    p_runs_scored: extra === null || (extra === "no_ball" && !byes) ? ran : 0,
    p_extras:
      extra === null ? 0
        : extra === "wide" ? 1 + any([0, 0, 1, 2, 4])
          : extra === "no_ball" ? 1 + (byes ? any([1, 2, 4]) : 0)
            : any([1, 2, 3, 4]),
    p_extra_type: extra,
    p_no_ball_runs: byes,
    p_is_wicket: out !== null,
    p_dismissal_type: out,
    p_fielder_id: out ? any(fielders) : null,
    p_dismissed_player_id:
      out === "run_out" || out === "obstructing" || out === "retired_hurt"
        ? any([striker, nonStriker].filter(Boolean))
        : out ? striker : null,
  };
}

/** One random match, `each` called after every step. */
async function play(
  seed: number,
  each: (ds: MemoryDataSource, ctx: ReturnType<typeof stage2Driver>["ctx"], what: string) => Promise<void>,
) {
  const pick = picks(seed);
  const { chance, any } = pick;
  // Tied at 0 and played on: a super over.
  const tied = chance(0.2);
  const rules: Partial<MatchesRow> = {
    overs_per_innings: tied ? 1 : any([2, 3, 4]),
    balls_per_over: any([6, 6, 8]),
    wickets_per_innings: any([4, 10]),
    innings_per_side: !tied && seed % 4 === 3 ? 2 : 1,
    wide_runs_to_batsman: chance(0.3),
    noball_extras_to_batsman: chance(0.3),
    wide_counts_as_ball_faced: chance(0.3),
    noball_counts_as_ball_faced: chance(0.7),
  };
  // Most balls in an over, wides and no-balls included: from two on.
  if (seed > 100) rules.max_balls_per_over = [2, 6, 8, 10][seed % 4];
  // The last batter bats on alone, by the match's rule or on the scorer's word.
  const batsOn = seed > 200;
  if (batsOn) {
    rules.max_balls_per_over = null;
    rules.wickets_per_innings = any([1, 2, 3]);
    rules.last_man_stands = chance(0.6);
  }
  const { ds, ctx } = stage2Driver(
    replaceDeep(syntheticTables(rules), "M", M) as Seed,
  );

  const step = async (): Promise<string> => {
    const inn = inningsOf(ds);
    const [bats, bowls] = inn.team_id === "TA" ? [A, B] : [B, A];
    const crease = inn.batting!.filter((b) => b.is_current_batsman);
    const striker = crease.find((b) => b.is_striker)?.user_id;
    const nonStriker = crease.find((b) => !b.is_striker)?.user_id;
    const alone = !nonStriker && striker !== undefined && inn.lone_batter_id === striker;
    const bowler = inn.bowling!.find((b) => b.is_current_bowler)?.user_id;
    const free = bats.filter(
      (id) => !inn.batting!.some((b) => b.user_id === id && (b.is_out || b.is_current_batsman)),
    );
    const log = ballLogOf(oversOf(ds));
    const deciding = tied && inn.innings_number <= 2;

    if (!deciding && log.length && chance(alone ? 0.3 : 0.17)) {
      const ball = any(log.slice(-12));
      const to = { p_match_id: M, p_innings_id: inn.id };
      const rare: Record<string, () => Promise<unknown>> = {
        undo: () => undoLastBall(ctx, M),
        "undo again": () => undoLastBall(ctx, M),
        retire: () =>
          retireBatter(ctx, {
            p_match_id: M,
            p_player_id: any([striker, nonStriker].filter((id) => id !== undefined)),
            p_type: any(["retired_hurt", "retired_out"]),
          }),
        "runs to the batting side": () =>
          awardPenaltyRuns(ctx, { p_match_id: M, p_runs: 5, p_type: any(["penalty", "bonus"]) }),
        "runs to the fielding side": () =>
          awardPenaltyRuns(ctx, {
            p_match_id: M,
            p_runs: 5,
            p_type: "penalty",
            p_team_id: inn.team_id === "TA" ? "TB" : "TA",
          }),
        "edit a ball": () =>
          updateBall(ctx, {
            p_match_id: M,
            p_ball_id: ball.id!,
            ...event(pick, ball.batsman_id!, ball.non_striker_id!, bowls),
            p_bowler_id: chance(0.3) ? any(bowls) : null,
            p_later_batter_id: any(free) ?? null,
          }),
        "swap the batters": () => swapBatters(ctx, { ...to, p_from_ball_id: ball.id! }),
        "the over's bowler": () =>
          correctOverBowler(ctx, { ...to, p_over_number: ball.over_number, p_bowler_id: any(bowls) }),
        "this over's bowler": () => reassignOverBowler(ctx, { p_match_id: M, p_bowler_id: any(bowls) }),
        "another batter": () =>
          replaceBatter(ctx, { p_match_id: M, p_from_id: ball.batsman_id!, p_to_id: any(free) }),
        "the other end": () => setCurrentBatsmen(ctx, M, nonStriker ?? striker!, alone ? null : striker!),
        "another bowler": () => setCurrentBowler(ctx, M, any(bowls)),
      };
      const what = any(Object.keys(rare));
      await rare[what]!();
      return what;
    }
    if (alone ? chance(0.05) : !striker || !nonStriker) {
      const left = striker ?? nonStriker;
      if (batsOn && !alone && left && chance(0.4)) {
        await setCurrentBatsmen(ctx, M, left, null);
        return "bats on alone";
      }
      await setCurrentBatsmen(ctx, M, striker ?? any(free), nonStriker ?? any(free));
      return alone ? "a late comer" : "batters";
    }
    if (!bowler) {
      await setCurrentBowler(ctx, M, any(bowls));
      return "bowler";
    }
    await recordBall(ctx, {
      p_match_id: M,
      p_bowler_id: bowler,
      p_batsman_id: striker!,
      p_non_striker_id: nonStriker ?? null,
      ...(deciding ? {} : event(pick, striker!, nonStriker ?? null, bowls, alone ? 0.04 : 0.15)),
    });
    return "ball";
  };

  for (let n = 0; n < 150; n += 1) {
    if (matchOf(ds).status !== "live") {
      if (!tied || inningsOf(ds).innings_number > 2) break;
      await startSuperOver(ctx, M);
    }
    let what: string;
    try {
      what = await step();
    } catch (err) {
      // Refused by the engine (somebody out, the bowler of the over before).
      if (!(err instanceof DbQueryError)) throw err;
      continue;
    }
    await each(ds, ctx, `match ${seed}, step ${n}: ${what}`);
  }
}

/**
 * Matches of every length, super overs too; in 40 a retired batter comes back
 * overs later. From 101 on with a limit of balls an over.
 */
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 40, 101, 102, 103, 104];
/** Matches where the last batter bats on alone for longest. */
const ALONE = [215, 222, 223, 255];
/** Those the phone takes in. */
const TAKEN_IN = [
  "runs",
  "wide",
  "no_ball",
  "bye",
  "leg_bye",
  "wicket",
  "retirement",
  "runs to the batting side",
  "alone: runs",
  "alone: wide",
  "alone: no_ball",
  "alone: bye",
  "alone: leg_bye",
  "alone: retirement",
  "alone: runs to the batting side",
];

describe("the undo the phone works out", () => {
  it("leaves what the server's leaves, after every step of random matches", async () => {
    /** By what is undone: how often it was worked out, and how often not. */
    const tally: Record<string, { worked: number; waits: number }> = {};
    for (const seed of [...SEEDS, ...ALONE]) {
      await play(seed, async (ds, ctx, what) => {
        const copy = copyOf(ds);
        let shown = await screenOf(ds);
        for (let again = 0; again < 3; again += 1) {
          const last = shown.base?.innings.last_ball;
          const undo = entryFromDocs(shown, NAMES);
          if (again === 0) {
            const count = (tally[kindOf(shown, last)] ??= { worked: 0, waits: 0 });
            count[undo ? "worked" : "waits"] += 1;
          }
          if (!undo) return;
          await undoLastBall({ ...ctx, ds: copy }, M);
          const at = `${what}, undo ${again + 1} of ${JSON.stringify(last)}`;
          const { innings, overs } = undo.before.base!;
          expect(compared(innings), at).toEqual(compared(inningsOf(copy)));
          const seen = new Set(shown.base!.overs.map((o) => o.id));
          expect(compared(overs), at).toEqual(
            compared(oversOf(copy).filter((o) => seen.has(o.id))),
          );
          expect(compared(undo.before.snapshot), at).toEqual(
            compared((await screenOf(copy)).snapshot),
          );
          // From the ball's own over alone: the same, or not at all.
          const own = shown.base!.overs.filter((o) => o.over_number === last!.over_number);
          const alone = docsBeforeLast(matchOf(ds) as never, shown.base!.innings, own);
          if (alone) expect(alone.innings, at).toEqual(innings);
          shown = undo.before;
        }
      });
    }

    for (const kind of TAKEN_IN) expect(tally[kind]?.worked, kind).toBeGreaterThanOrEqual(5);
    const of = (what: "worked" | "waits", taken: boolean) =>
      Object.entries(tally).reduce(
        (sum, [kind, n]) => sum + (TAKEN_IN.includes(kind) === taken ? n[what] : 0),
        0,
      );
    // A correction overs ago, runs awarded in the innings before.
    expect(of("waits", true) / of("worked", true)).toBeLessThan(0.05);
    expect(of("worked", false)).toBe(0);
  }, 60_000);

  /** The next ball, by whoever bowls to whoever faces. */
  async function ball(
    { ds, ctx }: Pick<ReturnType<typeof stage2Driver>, "ds" | "ctx">,
    entered: { p_runs_scored: number; p_extras?: number; p_extra_type?: string } = { p_runs_scored: 1 },
  ) {
    const { batting, bowling } = inningsOf(ds);
    const crease = batting!.filter((b) => b.is_current_batsman);
    await recordBall(ctx, {
      p_match_id: M,
      p_bowler_id: bowling!.find((b) => b.is_current_bowler)!.user_id,
      p_batsman_id: crease.find((b) => b.is_striker)!.user_id,
      p_non_striker_id: crease.find((b) => !b.is_striker)!.user_id,
      ...entered,
    });
  }
  const WIDE = { p_runs_scored: 0, p_extras: 1, p_extra_type: "wide" };

  /** An innings of `balls`, a run each, a bowler an over; `first` comes before them. */
  async function innings(
    balls: number,
    first: (ctx: ReturnType<typeof stage2Driver>["ctx"], bowls: string[]) => Promise<unknown> = async () => {},
  ) {
    const { ds, ctx } = stage2Driver(
      replaceDeep(syntheticTables({ overs_per_innings: 4 }), "M", M) as Seed,
    );
    await setCurrentBatsmen(ctx, M, A[0]!, A[1]!);
    await first(ctx, B);
    for (let n = 0; n < balls; n += 1) {
      if (n % 6 === 0) await setCurrentBowler(ctx, M, B[Math.floor(n / 6)]!);
      await ball({ ds, ctx });
    }
    return { ds, ctx };
  }

  it("takes a retirement back to who was on then, whoever came on since", async () => {
    const { ds, ctx } = await innings(8);
    await setCurrentBowler(ctx, M, B[2]!);
    await retireBatter(ctx, { p_match_id: M, p_player_id: A[0]!, p_type: "retired_hurt" });
    await setCurrentBowler(ctx, M, B[3]!);
    const { before } = entryFromDocs(await screenOf(ds), NAMES)!;
    expect(before.snapshot.bowlerId).toBe(B[2]);
    await undoLastBall(ctx, M);
    expect(compared(before.snapshot)).toEqual(compared((await screenOf(ds)).snapshot));
  });

  it("waits when the two overs at hand do not say enough", async () => {
    const { ds, ctx } = await innings(13);
    expect(entryFromDocs(await screenOf(ds), NAMES)).not.toBeNull();
    // The over before is two balls short now, so it is not over any more:
    // the last one that is lies before the two.
    for (const n of [8, 9]) {
      await updateBall(ctx, { p_match_id: M, p_ball_id: ballLogOf(oversOf(ds))[n]!.id!, ...WIDE });
    }
    expect(entryFromDocs(await screenOf(ds), NAMES)).toBeNull();

    // A bowler who never bowled, but was on when runs were awarded: the log
    // names them, two overs ago.
    const awarded = await innings(13, async (to, bowls) => {
      await setCurrentBowler(to, M, bowls[5]!);
      await awardPenaltyRuns(to, { p_match_id: M, p_runs: 5, p_type: "penalty" });
    });
    expect(entryFromDocs(await screenOf(awarded.ds), NAMES)).toBeNull();
  });

  it.each([
    ["after six balls", false],
    ["by a wide corrected to a ball", true],
  ])("waits when a ball of the next over lies before the last one, not at hand (the over was full %s)", async (_, wide) => {
    // A wide begins the second over; then the first is found a ball short.
    const { ds, ctx } = await innings(wide ? 0 : 6);
    const correct = (to: object) =>
      updateBall(ctx, { p_match_id: M, p_ball_id: ballLogOf(oversOf(ds))[0]!.id!, p_runs_scored: 0, ...to });
    if (wide) {
      await setCurrentBowler(ctx, M, B[0]!);
      await ball({ ds, ctx }, WIDE);
      for (let n = 0; n < 5; n += 1) await ball({ ds, ctx });
      await correct({ p_extras: 0, p_extra_type: null });
    }
    await setCurrentBowler(ctx, M, B[1]!);
    await ball({ ds, ctx }, WIDE);
    await correct(WIDE);
    await ball({ ds, ctx });
    expect(ballLogOf(oversOf(ds)).map((b) => b.over_number).slice(-3)).toEqual([0, 1, 0]);
    expect(entryFromDocs(await screenOf(ds), NAMES)).toBeNull();
    // With a bowler chosen that over is on the screen, the wide in it.
    await setCurrentBowler(ctx, M, B[2]!);
    const shown = await screenOf(ds);
    expect(shown.snapshot.thisOverDeliveries).toMatchObject([{ extra_type: "wide" }]);
    expect(entryFromDocs(shown, NAMES)).not.toBeNull();
  });

  it("waits when the innings' figures do not add up to its log", async () => {
    const { ds } = await innings(9);
    const { snapshot, base } = await screenOf(ds);
    const stored = base!.innings;
    const undo = (changed: Partial<Innings>, overs = base!.overs) =>
      entryFromDocs({ snapshot, base: { innings: { ...stored, ...changed }, overs } }, NAMES);
    expect(undo({})).not.toBeNull();
    // From before there were stands, or the two batters' shares of one.
    expect(undo({ partnerships: [] })).toBeNull();
    const [stand] = stored.partnerships!;
    expect(undo({ partnerships: [{ ...stand!, batsman1_runs: null }] })).toBeNull();
    // Old corrections: out earlier, and batting; or out, and at neither end.
    const out = { batsman_out_id: stored.last_ball!.batsman_id, wicket_number: 1 };
    expect(undo({ fall_of_wickets: [out as never] })).toBeNull();
    const wicket = { is_wicket: true, dismissal_type: "run_out", dismissed_player_id: A[8]! };
    const overs = base!.overs.map((o) => ({
      ...o,
      balls: o.balls.map((b) => (b.id === stored.last_ball!.id ? { ...b, ...wicket } : b)),
    }));
    expect(undo({}, overs)).toBeNull();
  });
});

/** A correction as Edit ball and Fix a mistake can ask for it, of the balls at hand. */
function correctionOf(
  pick: ReturnType<typeof picks>,
  { innings, overs }: NonNullable<Screen["base"]>,
): QueuedAction | null {
  const { chance, any } = pick;
  const log = ballLogOf(overs);
  const balls = oversToCorrect(log as never[], innings.id)
    .flatMap((o) => o.balls)
    .map((b) => log.find((x) => x.id === b.id)!);
  if (balls.length === 0) return null;
  const [bats, bowls] = innings.team_id === "TA" ? [A, B] : [B, A];
  const of = <T extends QueuedAction["type"]>(
    type: T,
    payload: Extract<QueuedAction, { type: T }>["payload"],
  ) => ({ queueId: "q", matchId: M, enqueuedAt: 0, type, payload }) as QueuedAction;
  const inningsId = innings.id;
  // The last ball most of all.
  const ball = chance(0.4) ? balls.sort((a, b) => a.seq! - b.seq!).at(-1)! : any(balls);
  if (chance(0.2)) {
    // The over being bowled too, though nothing but runs were awarded in it.
    const { over_number: overNumber } = chance(0.3) ? log.at(-1)! : ball;
    return of("correctOverBowler", { inningsId, overNumber, bowlerId: any(bowls) });
  }
  // Nobody was at the other end from a ball to somebody alone.
  if (chance(0.3) && !ball.alone) {
    const rest = log.slice(log.indexOf(ball));
    const until = any([
      null,
      rest.filter((b) => b.over_number === ball.over_number).at(-1),
      rest.find((b) => b.is_wicket),
    ]);
    return of("swapBatters", {
      inningsId,
      fromBallId: ball.id!,
      toBallId: until?.id ?? null,
      strikerId: ball.batsman_id,
    });
  }
  const now = event(pick, ball.batsman_id!, ball.non_striker_id ?? null, bowls);
  const edit = {
    ballId: ball.id!,
    runsScored: now.p_runs_scored,
    extras: now.p_extras,
    extraType: now.p_extra_type as "wide" | null,
    isWicket: now.p_is_wicket,
    dismissalType: now.p_dismissal_type,
    fielderId: now.p_fielder_id,
    dismissedPlayerId: now.p_dismissed_player_id,
    noBallRuns: now.p_no_ball_runs as "bye" | null,
    batsmanId: chance(0.15) ? any(bats) : null,
    bowlerId: chance(0.2) ? any(bowls) : null,
  };
  // Asked for when the batter it has out batted on.
  const [edited] = withCorrections([ball as never], [of("updateBall", edit)]);
  const on = battedOnAfter(log.map((b) => (b === ball ? edited! : b) as never), edited! as never);
  return of("updateBall", { ...edit, laterBatterId: on ? any(bats) : null });
}

/** `action` by the engine, as the queue sends it. */
function byTheEngine(ctx: ReturnType<typeof stage2Driver>["ctx"], action: QueuedAction): Promise<unknown> {
  switch (action.type) {
    case "updateBall": {
      const p = action.payload;
      return updateBall(ctx, {
        p_match_id: M,
        p_ball_id: p.ballId,
        p_runs_scored: p.runsScored,
        p_extras: p.extras,
        p_extra_type: p.extraType,
        p_is_wicket: p.isWicket,
        p_dismissal_type: p.dismissalType,
        p_fielder_id: p.fielderId,
        p_dismissed_player_id: p.dismissedPlayerId,
        p_no_ball_runs: p.noBallRuns,
        p_batsman_id: p.batsmanId,
        p_bowler_id: p.bowlerId,
        p_later_batter_id: p.laterBatterId,
      });
    }
    case "swapBatters": {
      const { inningsId, fromBallId, toBallId } = action.payload;
      return swapBatters(ctx, {
        p_match_id: M,
        p_innings_id: inningsId,
        p_from_ball_id: fromBallId,
        p_to_ball_id: toBallId,
      });
    }
    case "correctOverBowler": {
      const { inningsId, overNumber, bowlerId } = action.payload;
      return correctOverBowler(ctx, {
        p_match_id: M,
        p_innings_id: inningsId,
        p_over_number: overNumber,
        p_bowler_id: bowlerId,
      });
    }
    default:
      throw new Error(action.type);
  }
}

describe("a correction the phone works out", () => {
  it("leaves what the server's leaves, after every step of random matches", async () => {
    /** By what is corrected: how often it was worked out, and how often not. */
    const tally: Record<string, { worked: number; waits: number }> = {};
    for (const seed of [...SEEDS, ...ALONE]) {
      const pick = picks(seed + 1000);
      await play(seed, async (ds, ctx, what) => {
        const copy = copyOf(ds);
        let shown = await screenOf(ds);
        for (let again = 0; again < 3; again += 1) {
          const action = shown.base && correctionOf(pick, shown.base);
          if (!action || shown.snapshot.match.status !== "live") return;
          const folded = foldPending(shown, [action], NAMES);
          const at = `${what}, ${JSON.stringify(action)}`;
          const seen = new Set(shown.base!.overs.map((o) => o.id));
          try {
            await byTheEngine({ ...ctx, ds: copy }, action);
          } catch (err) {
            if (!(err instanceof DbQueryError)) throw err;
            expect(folded.applied, `${at}: ${err.message}`).toBe(0);
            continue;
          }
          const count = (tally[action.type] ??= { worked: 0, waits: 0 });
          count[folded.applied ? "worked" : "waits"] += 1;
          if (!folded.applied) return;
          const { innings, overs } = folded.state.base!;
          const stored = (copy.all("innings") as unknown as Innings[]).find((i) => i.id === innings.id)!;
          expect(compared(innings), at).toEqual(
            compared(folded.endsInnings ? { ...stored, is_completed: innings.is_completed } : stored),
          );
          expect(compared([...overs].sort((a, b) => a.over_number - b.over_number)), at).toEqual(
            compared(
              (copy.all("overs") as unknown as OversRow[])
                .filter((o) => seen.has(o.id))
                .sort((a, b) => a.over_number - b.over_number),
            ),
          );
          if (folded.endsInnings) return;
          expect(compared(folded.state.snapshot), at).toEqual(compared((await screenOf(copy)).snapshot));
          shown = folded.state as Screen;
        }
      });
    }
    const counts = Object.values(tally);
    expect(counts).toHaveLength(3);
    for (const { worked } of counts) expect(worked).toBeGreaterThan(100);
    const sum = (what: "worked" | "waits") => counts.reduce((n, count) => n + count[what], 0);
    // Mostly an over given to another, in an innings with runs awarded.
    expect(sum("waits") / sum("worked")).toBeLessThan(0.05);
  }, 60_000);

  it.each([false, true])("waits when two change places and nobody can tell when a third came in (back in: %s)", async (back) => {
    const { ds, ctx } = stage2Driver(replaceDeep(syntheticTables({}), "M", M) as Seed);
    const [a, b, late, c, d] = A as [string, string, string, string, string];
    await setCurrentBatsmen(ctx, M, a, b);
    await setCurrentBowler(ctx, M, B[0]!);
    const ball = {
      p_match_id: M,
      p_bowler_id: B[0]!,
      p_batsman_id: a,
      p_non_striker_id: b,
      p_runs_scored: 0,
    };
    await recordBall(ctx, ball);
    await recordBall(ctx, { ...ball, p_is_wicket: true, p_dismissal_type: "bowled" });
    await retireBatter(ctx, { p_match_id: M, p_player_id: b, p_type: "retired_hurt" });
    await setCurrentBatsmen(ctx, M, c, d);
    // Not a but b was out: so it was somebody else who came in, and retired alone.
    const [first, second] = ballLogOf(oversOf(ds));
    await updateBall(ctx, {
      p_match_id: M,
      p_ball_id: second!.id!,
      p_runs_scored: 0,
      p_extras: 0,
      p_extra_type: null,
      p_is_wicket: true,
      p_dismissal_type: "run_out",
      p_dismissed_player_id: b,
      p_later_batter_id: late,
    });
    if (back) {
      await retireBatter(ctx, { p_match_id: M, p_player_id: d, p_type: "retired_hurt" });
      await setCurrentBatsmen(ctx, M, c, late);
      await recordBall(ctx, { ...ball, p_batsman_id: c, p_non_striker_id: late });
    }
    const swap = {
      queueId: "q",
      matchId: M,
      enqueuedAt: 0,
      type: "swapBatters",
      payload: { inningsId: inningsOf(ds).id, fromBallId: first!.id!, toBallId: first!.id!, strikerId: a },
    } as QueuedAction;
    expect(foldPending(await screenOf(ds), [swap], NAMES).applied).toBe(0);
    await byTheEngine(ctx, swap);
    expect(inningsOf(ds).batting!.map((r) => r.user_id)).toEqual([a, b, late, c, d]);
  });
});
