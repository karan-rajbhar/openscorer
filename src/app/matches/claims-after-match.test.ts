/**
 * A player whose id changes around a match that is on ("This is me", a merge
 * by hand), over the real scoring code: a yes waits for the match's end,
 * however it ends, and what was on the scorer's phone all the while still
 * finds the player it names.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
const { after, server } = vi.hoisted(() => ({
  after: vi.fn<(work: () => Promise<void>) => void>(),
  server: { client: null as unknown },
}));
vi.mock("next/server", () => ({ after }));
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => server.client }));

import { replayActions } from "~/app/api/scoring/replay/dispatch";
import { answerClaim, claimPlayer } from "~/app/players/claims";
import {
  addExistingPlayerQuick,
  addExistingPlayersQuick,
  addPlayerToTeam,
  mergePlayerInto,
} from "~/app/teams/actions";
import type { AppUser } from "~/lib/firebase/auth-types";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import { ensureOwnProfile } from "~/lib/firebase/rpc/profiles";
import { OVERS_COLLECTION } from "~/lib/firebase/scorecard";
import {
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
} from "~/lib/firebase/scoring/__fixtures__/golden";
import { stage2Driver } from "~/lib/firebase/scoring/__fixtures__/stage2";
import { serverClientFor, type ServerClient } from "~/lib/firebase/server-client";
import type {
  BattingPerformancesRow,
  BowlingPerformancesRow,
  InningsRow,
} from "~/lib/firebase/types";
import { squadPlayerIdOf } from "~/lib/squad-player-id";
import { abandonMatch, deleteMatch, endInnings, setPlayerOfTheMatch } from "./mutations";

const SCORER = "admin-user";
const CAPTAIN = "captain";
const ME = "me";

/** A match of so many overs a side, after these balls, whose teams `CAPTAIN` runs. */
async function played(overs: number, balls: number[]) {
  const side = stage2Driver(syntheticTables({ overs_per_innings: overs }), true);
  const { ds } = side;
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  for (const runs of balls) await replay.step({ kind: "ball", ball: { runs } });
  await ds.insert("users", [
    { id: ME, full_name: "Edvin Norling" },
    { id: CAPTAIN, full_name: "Ravi Shinde" },
  ]);
  for (const team of ds.all("teams")) await ds.update("teams", team.id, { created_by: CAPTAIN });

  const signIn = (id: string) => {
    server.client = serverClientFor({
      ds,
      db: null,
      getUser: async () => ({ id, email: null, phone: null, user_metadata: {} }) as AppUser,
    });
  };
  const innings = () =>
    (ds.all("innings") as unknown as InningsRow[]).sort((a, b) => b.innings_number - a.innings_number)[0]!;
  const batting = (innings().batting as BattingPerformancesRow[]).filter((b) => b.is_current_batsman);
  const bowler = (innings().bowling as BowlingPerformancesRow[]).find((b) => b.is_current_bowler)?.user_id;
  /** One more run, by whoever was in when the phone lost its signal. */
  const ball = (id: string, more: object = {}) => ({
    id,
    type: "recordBall",
    payload: {
      matchId: "M",
      bowlerId: bowler,
      batsmanId: batting.find((b) => b.is_striker)!.user_id,
      nonStrikerId: batting.find((b) => !b.is_striker)!.user_id,
      event: { runsScored: 1 },
      ...more,
    },
  });
  /** Correct a ball: the last one. */
  const edit = (more: object) => {
    const ballId = (ds.all(OVERS_COLLECTION).at(-1)!.balls as { id: string }[]).at(-1)!.id;
    return { type: "updateBall", payload: { ballId, runsScored: 0, extras: 0, isWicket: false, ...more } };
  };
  /** What waited on the scorer's phone, or was entered just now. */
  const send = async (actions: { id: string; type: string; payload?: object }[], minutesAgo = 20) => {
    signIn(SCORER);
    const queuedAt = Date.now() - minutesAgo * 60_000;
    const { results } = await replayActions(
      server.client as ServerClient,
      "M",
      actions.map((a) => ({ ...a, queuedAt })),
    );
    return results.map((r) => r.error ?? r.status);
  };
  const named = (id: string) =>
    JSON.stringify([ds.all("innings"), ds.all(OVERS_COLLECTION), ds.all("player_matches")]).includes(JSON.stringify(id));
  const squadOf = (id: string) => ds.all("team_players").filter((r) => r.user_id === id);
  /** Added by name, as `edvin`. */
  const byName = (id: string) => ds.update("users", id, { is_placeholder: true, full_name: "edvin" });
  const byHand = async (from: string, to = ME) => {
    const before = server.client;
    signIn(CAPTAIN);
    expect((await mergePlayerInto(String(squadOf(from)[0]!.team_id), from, to)).error).toBeNull();
    expect(named(from)).toBe(false);
    server.client = before;
  };
  return { ds, innings, striker: batting.find((b) => b.is_striker)!.user_id, signIn, ball, edit, send, named, squadOf, byName, byHand };
}

/** One over a side, all but its last ball; the batter on strike has no account. */
async function oneBallLeft() {
  const m = await played(1, [4, 1, 1, 2, 0, 1, /* the second innings */ 1, 0, 2, 0, 0]);
  await m.byName(m.striker);
  return m;
}

/** The phone added `p-old` by name to another team some weeks ago; they are somebody else by now. */
async function remembered() {
  const m = await played(1, [1]);
  await m.ds.insert("users", [{ id: "p-old", full_name: "edvin", is_placeholder: true }]);
  await m.ds.insert("teams", [{ id: "TC", name: "Mill Owls", created_by: CAPTAIN }]);
  await m.ds.insert("team_players", [{ id: "tc-old", team_id: "TC", user_id: "p-old" }]);
  await m.byHand("p-old");
  return m;
}

type Played = Awaited<ReturnType<typeof played>>;
type Sent = { type: string; payload: object };

/** Everything a phone queues that names a player, of whom it knows the id they had. */
const NAMED_BY_THE_PHONE: [string, "at the crease" | "to bat" | "in the field", (m: Played, id: string) => Sent[]][] = [
  ["comes in", "to bat", (m, strikerId) => [
    m.ball("", { event: { isWicket: true, dismissalType: "bowled" } }),
    { type: "setBatsmen", payload: { strikerId, nonStrikerId: m.ball("").payload.nonStrikerId } },
  ]],
  ["retires", "at the crease", (_, playerId) => [{ type: "retireBatter", payload: { playerId, type: "retired_hurt" } }]],
  ["is out", "at the crease", (m, dismissedPlayerId) => [
    m.ball("", { event: { isWicket: true, dismissalType: "run_out", dismissedPlayerId } }),
  ]],
  ["batted, not who was recorded", "to bat", (m, toId) => [{ type: "replaceBatter", payload: { fromId: m.striker, toId } }]],
  ["faced that ball", "to bat", (m, batsmanId) => [m.edit({ batsmanId })]],
  ["bowls from here", "in the field", (_, bowlerId) => [{ type: "setBowler", payload: { bowlerId } }]],
  ["bowled this over", "in the field", (_, bowlerId) => [{ type: "reassignOverBowler", payload: { bowlerId } }]],
  ["bowled that over", "in the field", (m, bowlerId) => [
    { type: "correctOverBowler", payload: { inningsId: m.innings().id, overNumber: 0, bowlerId } },
  ]],
  ["bowled that ball", "in the field", (m, bowlerId) => [m.edit({ bowlerId })]],
  ["takes the catch", "in the field", (m, fielderId) => [
    m.ball("", { event: { isWicket: true, dismissalType: "caught", fielderId } }),
  ]],
  ["took that catch", "in the field", (m, fielderId) => [
    m.edit({ isWicket: true, dismissalType: "caught", dismissedPlayerId: m.striker, fielderId }),
  ]],
];

/** What was left for after the response. */
const afterwards = async () => {
  for (const [work] of after.mock.calls.splice(0)) await work();
};

beforeEach(() => {
  after.mockClear();
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

describe("a yes while the match is on", () => {
  async function saidYes() {
    const m = await oneBallLeft();
    m.signIn(ME);
    const asked = await claimPlayer(m.striker);
    m.signIn(CAPTAIN);
    expect(await answerClaim(asked.data!.id, true)).toEqual({ data: { state: "waits" }, error: null });
    await afterwards();
    expect(m.named(ME)).toBe(false);
    return { ...m, claim: () => m.ds.all("player_claims")[0] };
  }

  it("is done with the last ball, which names the player as the phone knew them", async () => {
    const m = await saidYes();
    expect(await m.send([m.ball("last")])).toEqual(["applied"]);
    // Not before the scorer has their answer.
    expect(m.claim()).toMatchObject({ state: "waits" });
    await afterwards();
    expect(m.claim()).toMatchObject({ state: "done" });
    expect(m.named(m.striker)).toBe(false);
    expect(m.ds.all("player_matches").find((r) => r.user_id === ME)).toMatchObject({
      match_id: "M",
      batting: [expect.objectContaining({ user_id: ME })],
    });
    expect(await m.ds.getById("users", m.striker)).toBeNull();

    // The phone had more to send: that ball taken back, and entered again.
    expect(await m.send([{ id: "undo", type: "undoLastBall" }, m.ball("again")])).toEqual(["applied", "applied"]);
    expect(m.named(m.striker)).toBe(false);
    expect(await m.ds.getById("matches", "M")).toMatchObject({ status: "completed" });
  });

  it.each([
    ["the innings is ended", () => endInnings("M", "end-1", 2)],
    ["it is ended early", () => abandonMatch("M", { reason: "Rain", resultType: "no_result" })],
    ["it is deleted", (title: string) => deleteMatch("M", title)],
  ])("is done when %s", async (_, end) => {
    const m = await saidYes();
    m.signIn(SCORER);
    expect((await end(String((await m.ds.getById("matches", "M"))?.title))).error).toBeNull();
    await afterwards();
    expect(m.claim()).toMatchObject({ state: "done" });
    expect(m.named(m.striker)).toBe(false);
    expect(m.squadOf(ME)).toHaveLength(1);
  });
});

describe("a player put together with another by hand while the match is on", () => {
  it("is found by a ball that waited on the scorer's phone", async () => {
    const m = await oneBallLeft();
    await m.byHand(m.striker);
    expect(await m.send([m.ball("last")])).toEqual(["applied"]);
    expect(m.named(m.striker)).toBe(false);
    expect(await m.ds.getById("matches", "M")).toMatchObject({ status: "completed" });
  });

  it.each(NAMED_BY_THE_PHONE)("is found when the scorer says who %s", async (_, where, sent) => {
    const m = await played(2, [0, 0, 2]);
    const id = { "at the crease": m.striker, "to bat": SYNTHETIC_ROSTERS.TA![7]!, "in the field": SYNTHETIC_ROSTERS.TB![0]! }[where];
    const actions = sent(m, id).map((a, i) => ({ ...a, id: `sent-${i}` }));
    await m.byName(id);
    await m.byHand(id);
    expect(await m.send(actions, 0)).toEqual(actions.map(() => "applied"));
    expect([m.named(id), m.named(ME)]).toEqual([false, true]);
  });

  it("is found while the rest of their matches are still moving", async () => {
    const m = await oneBallLeft();
    for (let i = 1; i <= 11; i += 1) {
      await m.ds.insert("matches", [{ id: `old-${i}`, status: "completed" }]);
      await m.ds.insert("player_matches", [{ id: `old-${i}`, match_id: `old-${i}`, user_id: m.striker }]);
    }
    m.signIn(CAPTAIN);
    const first = await mergePlayerInto(String(m.squadOf(m.striker)[0]!.team_id), m.striker, ME);
    expect(first.data).toMatchObject({ remaining: 1, done: false });
    expect(await m.send([m.ball("last")])).toEqual(["applied"]);
    expect(JSON.stringify(m.innings())).not.toContain(`"${m.striker}"`);
  });

  it.each([["at once", 0], ["after a while", 20]])("bowls the next over, chosen and sent %s, under the id they have now", async (_, minutesAgo) => {
    const m = await played(2, [1, 0, 0, 0, 0, 0]);
    // In the squad, and in no scorecard so far: the match itself had nothing to move.
    const bowler = SYNTHETIC_ROSTERS.TB![0]!;
    await m.byName(bowler);
    await m.byHand(bowler);
    const setBowler = { id: "over-2", type: "setBowler", payload: { bowlerId: bowler } };
    expect(await m.send([setBowler], minutesAgo)).toEqual(["applied"]);
    expect(await m.send([m.ball("ball-7", { bowlerId: bowler })], minutesAgo)).toEqual(["applied"]);
    expect(m.named(bowler)).toBe(false);
    expect((m.innings().bowling as BowlingPerformancesRow[]).find((b) => b.user_id === ME)).toMatchObject({
      balls_bowled: 1,
    });
  });

  it.each([["at once", 0], ["after a while", 20]])("has the catch they took, sent %s", async (_, minutesAgo) => {
    const m = await played(1, [1]);
    const fielder = SYNTHETIC_ROSTERS.TB![0]!;
    await m.byName(fielder);
    await m.byHand(fielder);
    const caught = { isWicket: true, dismissalType: "caught", fielderId: fielder };
    expect(await m.send([m.ball("ball-2", { event: caught })], minutesAgo)).toEqual(["applied"]);
    expect([m.named(fielder), m.named(ME)]).toEqual([false, true]);
  });

  it("is found when the phone puts them in a squad as it remembers them, and in what they do then", async () => {
    const m = await remembered();
    const add = { id: "add-1", type: "addSquadPlayer", payload: { teamId: "TB", userId: "p-old", name: "edvin", isNew: false } };
    expect(await m.send([add], 0)).toEqual(["applied"]);
    expect(m.squadOf(ME).map((r) => r.team_id).sort()).toEqual(["TB", "TC"]);
    const caught = { isWicket: true, dismissalType: "caught", fielderId: "p-old" };
    expect(await m.send([m.ball("ball-2", { event: caught })], 0)).toEqual(["applied"]);
    expect([m.named("p-old"), m.named(ME)]).toEqual([false, true]);
  });

  it("is found by the ball after it too, when the scorer's screen has not heard of it yet", async () => {
    const m = await played(1, [1]);
    await m.byName(m.striker);
    await m.byHand(m.striker);
    // Nothing waited: found because the first is refused, and for the rest at once.
    m.ds.readsByTable = {};
    const two = m.ball("ball-2", { event: { runsScored: 2 } });
    expect(await m.send([two, m.ball("ball-3")], 0)).toEqual(["applied", "applied"]);
    expect(m.ds.readsByTable.player_merges).toBe(3);
    expect(m.named(m.striker)).toBe(false);
    expect((m.innings().batting as BattingPerformancesRow[]).find((b) => b.user_id === ME)).toMatchObject({
      balls_faced: 2,
      runs_scored: 3,
    });
  });

  it("is refused all the same what is wrong under that id too, and the ball behind it stays", async () => {
    const m = await oneBallLeft();
    const { batsmanId, nonStrikerId } = m.ball("last").payload;
    await m.byHand(m.striker);
    const wrongEnd = m.ball("last", { batsmanId: nonStrikerId, nonStrikerId: batsmanId });
    expect(await m.send([wrongEnd, m.ball("next")], 0)).toEqual([
      "The batters at the crease had changed, perhaps on another phone.",
    ]);
    expect(await m.ds.getById("matches", "M")).toMatchObject({ status: "live" });
  });

  it("is player of the match as who they are now, though the scorer's screen has their old id", async () => {
    const m = await oneBallLeft();
    await m.byHand(m.striker);
    m.signIn(SCORER);
    expect(await setPlayerOfTheMatch("M", m.striker)).toEqual({ success: true, error: null });
    expect((await m.ds.getById("matches", "M"))?.player_of_the_match_id).toBe(ME);
  });

  it("joins a squad as who they are now, wherever a phone still offers them", async () => {
    const m = await remembered();
    m.signIn(CAPTAIN);
    const teams = ["TD", "TE", "TF"];
    await m.ds.insert("teams", teams.map((id) => ({ id, name: `Sunday ${id}`, created_by: CAPTAIN })));
    expect((await addExistingPlayerQuick("TD", "p-old")).data).toEqual({ user_id: ME, full_name: "Edvin Norling" });
    // Ticked together with who they are now, and with somebody else.
    expect((await addExistingPlayersQuick("TE", ["p-old", ME, CAPTAIN])).data).toEqual({
      added: [expect.objectContaining({ user_id: ME }), expect.objectContaining({ user_id: CAPTAIN })],
      refused: [],
    });
    expect(await addPlayerToTeam("TF", "p-old", "captain")).toEqual({ success: true });
    expect(m.squadOf(ME).map((r) => r.team_id).sort()).toEqual(["TC", ...teams]);
    expect((await m.ds.getById("teams", "TF"))?.captain_id).toBe(ME);
    expect(m.squadOf("p-old")).toEqual([]);
  });

  it.each([["at once", 0], ["after a while", 20]])("is not made once more when adding them is sent again %s", async (_, minutesAgo) => {
    const m = await played(1, [1]);
    const id = "3f0c9a52-6d1e-4b7a-9c55-0a1b2c3d4e5f";
    const player = squadPlayerIdOf("TA", id);
    const add = { id, type: "addSquadPlayer", payload: { teamId: "TA", userId: player, name: "edvin", isNew: true } };
    expect(await m.send([add], 0)).toEqual(["applied"]);
    expect(m.squadOf(player)).toHaveLength(1);
    await m.byHand(player);
    // Its first answer never arrived.
    expect(await m.send([{ ...add, resent: true } as typeof add], minutesAgo)).toEqual(["applied"]);
    expect(await m.ds.getById("users", player)).toBeNull();
    expect(m.squadOf(ME)).toHaveLength(1);
  });

  it("is found when it was their own first sign-in, invited by email", async () => {
    const m = await oneBallLeft();
    await m.ds.insert("users_private", [{ id: m.striker, email: "edvin@example.com" }]);
    await ensureOwnProfile(derivedFieldsDataSource(m.ds), {
      id: "invited",
      email: "edvin@example.com",
      phone: null,
      user_metadata: { full_name: "Edvin Moberg" },
    });
    expect(m.named(m.striker)).toBe(false);
    expect(await m.send([m.ball("last")])).toEqual(["applied"]);
    expect(m.named(m.striker)).toBe(false);
    expect(m.named("invited")).toBe(true);
  });

  it("is found again when that changes while their balls are being saved", async () => {
    const m = await played(5, [1]);
    const { batsmanId, nonStrikerId } = m.ball("x").payload;
    await m.byName(batsmanId);
    await m.byName(nonStrikerId);
    await m.ds.insert("users", [{ id: "tobias", full_name: "Tobias Falk" }]);
    await m.byHand(batsmanId);
    // The first ball is refused and looked up; before it is sent again the other batter goes too.
    const read = m.ds.getByIds.bind(m.ds);
    let looked = 0;
    vi.spyOn(m.ds, "getByIds").mockImplementation(async (table, ids) => {
      const rows = await read(table, ids);
      if (table === "player_merges" && (looked += 1) === 1) await m.byHand(nonStrikerId, "tobias");
      return rows;
    });
    const dot = { event: { runsScored: 0 } };
    expect(await m.send([m.ball("ball-2", dot), m.ball("ball-3", dot)])).toEqual(["applied", "applied"]);
    expect([m.named(batsmanId), m.named(nonStrikerId)]).toEqual([false, false]);
  });

  it.each([0, 20])("costs a ball sent after %s minutes nothing", async (minutesAgo) => {
    const m = await oneBallLeft();
    m.ds.readsByTable = {};
    expect(await m.send([m.ball("last")], minutesAgo)).toEqual(["applied"]);
    expect(m.ds.readsByTable.player_merges).toBeUndefined();
  });

  it("is not given up when that cannot be looked up just then", async () => {
    const m = await oneBallLeft();
    await m.byHand(m.striker);
    const read = m.ds.getByIds.bind(m.ds);
    const down = vi.spyOn(m.ds, "getByIds").mockImplementation(async (table, ids) => {
      if (table === "player_merges") throw new Error("14 UNAVAILABLE");
      return read(table, ids);
    });
    // No answer for it: the phone keeps it, and all behind it.
    expect(await m.send([m.ball("last"), m.ball("next")])).toEqual([]);
    down.mockRestore();
    expect(await m.send([m.ball("last")])).toEqual(["applied"]);
    expect(m.named(m.striker)).toBe(false);
  });
});
