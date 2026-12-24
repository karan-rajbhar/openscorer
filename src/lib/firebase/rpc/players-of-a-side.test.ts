/**
 * A batter is one of the batting side and a bowler one of the bowling side:
 * in its squad, or on this match's scorecard for it, or in no squad of the
 * match and a team-mate of who scores. So is whoever a correction names. A
 * new ball is never refused for its fielder, as every ball scored after it
 * waits behind it: one of neither is stored as nobody, like "Not sure who".
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  ADMIN,
  GoldenReplay,
  SYNTHETIC_ROSTERS,
  syntheticTables,
  type BallSpec,
} from "../scoring/__fixtures__/golden";
import { stage2Driver } from "../scoring/__fixtures__/stage2";
import { derivedFieldsDataSource } from "../derived-fields";
import type { RecordBallArgs } from "../scoring/ball-docs";
import type { OversRow } from "../scorecard";
import { SQUAD_LEAVERS } from "../squad-leavers";
import type { InningsRow } from "../types";
import {
  correctOverBowler,
  reassignOverBowler,
  recordBall,
  replaceBatter,
  retireBatter,
  setCurrentBatsmen,
  setCurrentBowler,
  startSuperOver,
  updateBall,
  type UpdateBallArgs,
} from "./scoring";

const MADE = "2026-12-20T09:00:00.000Z";
const BEFORE = "2026-12-19T09:00:00.000Z";

/**
 * TA bats, a run and a wicket in: a1 is at the crease, the next batter is
 * due. `guest` has a profile and is in no squad, `c1` is in another team's.
 */
async function started({ overs = 5, incremental = true } = {}) {
  const tables = syntheticTables({ overs_per_innings: overs, created_at: MADE });
  tables.users!.push(
    { id: "guest", full_name: "Guest" },
    { id: "c1", full_name: "Player C1" },
  );
  tables.team_players!.push({ id: "tp_c1", team_id: "TC", user_id: "c1" });
  const side = stage2Driver(tables, incremental);
  const { ctx, ds } = side;
  const replay = new GoldenReplay(side, "M", SYNTHETIC_ROSTERS);
  const score = async (...balls: BallSpec[]) => {
    for (const ball of balls) {
      const said = await replay.step({ kind: "ball", ball });
      if (said instanceof Error) throw said;
    }
  };
  await score({ runs: 1 }, { wicket: "bowled" });
  const innings = async () => (await replay.currentInnings()) as InningsRow;
  const bowler = (await innings()).bowling![0]!.user_id;
  const balls = () =>
    (ds.all("overs") as unknown as OversRow[]).flatMap((o) => o.balls);
  // As the app takes somebody out of a squad, and with no trace of it.
  const leaves = (id: string) =>
    derivedFieldsDataSource(ds).delete("team_players", `tp_${id}`);
  const goes = (id: string) => ds.delete("team_players", `tp_${id}`);
  return { ctx, ds, replay, score, innings, bowler, balls, leaves, goes };
}
type Match = Awaited<ReturnType<typeof started>>;

const correct = (
  { ctx, balls }: Match,
  who: Partial<UpdateBallArgs>,
  index = 0,
) =>
  updateBall(ctx, {
    p_match_id: "M",
    p_ball_id: balls()[index]!.id,
    p_runs_scored: 1,
    p_extras: 0,
    ...who,
  });

type Door = (m: Match, id: string) => Promise<unknown>;
const BATTERS: Record<string, Door> = {
  "the next batter": ({ ctx }, id) => setCurrentBatsmen(ctx, "M", id, "a1"),
  "the batter of a corrected ball": (m, id) => correct(m, { p_batsman_id: id }),
  "who was out on a corrected ball": (m, id) =>
    correct(m, {
      p_is_wicket: true,
      p_dismissal_type: "run_out",
      p_dismissed_player_id: id,
    }),
  "a batter who retires": ({ ctx }, id) =>
    retireBatter(ctx, {
      p_match_id: "M",
      p_player_id: id,
      p_type: "retired_hurt",
    }),
  "the batter who really batted": ({ ctx }, id) =>
    replaceBatter(ctx, { p_match_id: "M", p_from_id: "a1", p_to_id: id }),
};
const BOWLERS: Record<string, Door> = {
  "a bowler": ({ ctx }, id) => setCurrentBowler(ctx, "M", id),
  "the bowler of a corrected ball": (m, id) => correct(m, { p_bowler_id: id }),
  "who bowled this over": ({ ctx }, id) =>
    reassignOverBowler(ctx, { p_match_id: "M", p_bowler_id: id }),
  "who bowled an earlier over": ({ ctx }, id) =>
    correctOverBowler(ctx, {
      p_match_id: "M",
      p_innings_id: "INN1",
      p_over_number: 0,
      p_bowler_id: id,
    }),
};

/** Each with one of their side who has done nothing yet, and the team. */
const DOORS = [
  ...Object.entries(BATTERS).map(([what, name]) => ({ what, name, own: "a9", team: "TA" })),
  ...Object.entries(BOWLERS).map(([what, name]) => ({ what, name, own: "b4", team: "TB" })),
];

const REFUSED =
  /player_not_in_team|player_not_in_batting_team|bowler_in_batting_team/;

describe.each(DOORS)("$what", ({ name, own, team }) => {
  it("is one of their side's squad", async () => {
    for (const id of ["guest", "c1", "nobody", own === "a9" ? "b4" : "a9"]) {
      const m = await started();
      const before = [await m.innings(), m.balls()];
      await expect(name(m, id), id).rejects.toThrow(REFUSED);
      expect([await m.innings(), m.balls()]).toEqual(before);
    }
    await name(await started(), own);
  });

  it("may have left it since the match was made, not before", async () => {
    const left = async () => {
      const m = await started();
      await m.leaves(own);
      return m;
    };
    await name(await left(), own);
    const before = await left();
    await before.ds.update(SQUAD_LEAVERS, `${team}_${own}`, { left_at: BEFORE });
    await expect(name(before, own)).rejects.toThrow(REFUSED);
    // Nobody has that id any more.
    const gone = await left();
    await gone.ds.delete("users", own);
    await expect(name(gone, own)).rejects.toThrow(REFUSED);
  });

  it("is the player they were put together with, once their place moves", async () => {
    const merged = async (fields: object) => {
      const m = await started();
      const row = await m.ds.getById("team_players", `tp_${own}`);
      await m.ds.insert("player_merges", [
        { id: own, to: "guest", matches: [], squads: [row], done_at: null, ...fields },
      ]);
      return m;
    };
    // The new one's squad row is on its way.
    const moving = await merged({});
    await moving.leaves(own);
    await expect(name(moving, own)).rejects.toThrow(REFUSED);
    await name(moving, "guest");
    // Settled, with nothing moved yet: both are who they were.
    const settled = await merged({ squads: null });
    await expect(name(settled, "guest")).rejects.toThrow(REFUSED);
    await name(settled, own);
  });

  it("may be in neither squad: a team-mate of who scores, or made the match", async () => {
    for (const uid of [ADMIN, "helper"]) {
      const m = await started();
      const asked = { ...m, ctx: { ...m.ctx, uid } };
      await m.ds.update("matches", "M", { match_admins: ["helper"] });
      const [other, played] = own === "a9" ? ["b4", m.bowler] : ["a9", "a2"];
      // All of them in Charlie's squad, like who made the match.
      await m.ds.insert(
        "team_players",
        [ADMIN, other, played].map((id) => ({
          id: `tc_${id}`,
          team_id: "TC",
          user_id: id,
        })),
      );
      // Not one of the other side's squad, or on its scorecard.
      await m.goes(played);
      for (const id of [other, played, "guest"])
        await expect(name(asked, id), id).rejects.toThrow(REFUSED);
      await name(asked, "c1");
    }
  });

  it("stays a team-mate when either of the two has left that team since", async () => {
    const mates = async (gone: string) => {
      const m = await started();
      await m.ds.insert(
        "team_players",
        ["TC", "TA", "TB"].map((team) => ({ id: team === "TC" ? `tp_${ADMIN}` : `${team}_admin`, team_id: team, user_id: ADMIN })),
      );
      await m.ds.update("matches", "M", { match_admins: ["helper"] });
      await m.leaves(gone);
      return { ...m, ctx: { ...m.ctx, uid: "helper" } };
    };
    for (const gone of ["c1", ADMIN]) {
      await name(await mates(gone), "c1");
      const before = await mates(gone);
      await before.ds.update(SQUAD_LEAVERS, `TC_${gone}`, { left_at: BEFORE });
      await expect(name(before, "c1"), gone).rejects.toThrow(REFUSED);
    }
    // The other side's own does not change sides by leaving it.
    const other = own === "a9" ? "b4" : "a9";
    await expect(name(await mates(other), other)).rejects.toThrow(REFUSED);
  });
});

describe("somebody on the scorecard", () => {
  it("bats and bowls on for their side, whoever took them out of its squad", async () => {
    const m = await started();
    await setCurrentBowler(m.ctx, "M", "b4");
    for (const id of ["a1", "a2", m.bowler]) await m.goes(id);
    await setCurrentBowler(m.ctx, "M", m.bowler);
    // Nor is the next batter held up by the one at the other end.
    await setCurrentBatsmen(m.ctx, "M", "a9", "a1");
    await setCurrentBatsmen(m.ctx, "M", "a1", "a9");
    await correct(m, { p_bowler_id: "b4" });
    await correct(m, { p_bowler_id: m.bowler });
    await retireBatter(m.ctx, {
      p_match_id: "M",
      p_player_id: "a1",
      p_type: "retired_hurt",
    });
    // For that side alone.
    await expect(setCurrentBowler(m.ctx, "M", "a2")).rejects.toThrow(REFUSED);
    await expect(
      setCurrentBatsmen(m.ctx, "M", m.bowler, "a9"),
    ).rejects.toThrow(REFUSED);
  });

  it("does so in a super over too, by what they did in the match", async () => {
    const m = await started({ overs: 1 });
    await m.score({}, {}, {}, {});
    await setCurrentBowler(m.ctx, "M", "a1");
    await m.score({ runs: 1 }, {}, {}, {}, {}, {});
    await startSuperOver(m.ctx, "M");
    const { team_id, innings_number } = await m.innings();
    expect([team_id, innings_number]).toEqual(["TB", 3]);
    for (const id of ["a1", "b1", "b2"]) await m.goes(id);
    await setCurrentBatsmen(m.ctx, "M", "b2", "b1");
    await setCurrentBowler(m.ctx, "M", "a1");
    await expect(setCurrentBowler(m.ctx, "M", "b9")).rejects.toThrow(
      "bowler_in_batting_team",
    );
  });
});

describe("somebody in both squads", () => {
  it("bowls for one side and bats for the other", async () => {
    const m = await started();
    await m.ds.insert("team_players", [
      { id: "both", team_id: "TB", user_id: "a9" },
    ]);
    await m.score({ batsman: "a5", bowler: "a9", wicket: "bowled" });
    await setCurrentBowler(m.ctx, "M", "b4");
    await setCurrentBatsmen(m.ctx, "M", "a9", "a1");
  });

  it("is everybody when a club plays itself, with the same people in both", async () => {
    const m = await started();
    const { TA, TB } = SYNTHETIC_ROSTERS;
    await m.ds.insert("team_players", [
      ...TA.map((id) => ({ id: `x_${id}`, team_id: "TB", user_id: id })),
      ...TB.map((id) => ({ id: `x_${id}`, team_id: "TA", user_id: id })),
    ]);
    await m.score({ batsman: "b9", bowler: "a9", wicket: "caught", fielder: "a8" });
    expect(m.balls()[2]).toMatchObject({
      batsman_id: "b9",
      bowler_id: "a9",
      fielder_id: "a8",
    });
  });
});

describe("a fielder", () => {
  const caught = { p_is_wicket: true, p_dismissal_type: "caught" };

  it.each([true, false])(
    "of neither the side nor the scorecard is nobody, and the ball counts (incremental: %s)",
    async (incremental) => {
      for (const fielder of ["guest", "c1", "nobody", "a9"]) {
        const m = await started({ incremental });
        await m.score({ batsman: "a5", wicket: "caught", fielder });
        expect(m.balls()[2], fielder).toMatchObject({
          is_wicket: true,
          dismissal_type: "caught",
          fielder_id: null,
        });
        const { total_wickets, fall_of_wickets } = await m.innings();
        expect(total_wickets).toBe(2);
        expect(fall_of_wickets!.at(-1)!.fielder_id ?? null).toBeNull();
      }
    },
  );

  it("of the side is kept: in its squad, or taken out of it since", async () => {
    const m = await started();
    await m.leaves("b3");
    await m.goes("b5");
    await m.ds.insert("player_merges", [
      { id: "b5", to: "guest", matches: [], squads: [{ team_id: "TB" }], done_at: null },
    ]);
    for (const [batsman, fielder] of [
      ["a5", "b2"],
      ["a6", "b3"],
      // Another player by now: the catch is theirs.
      ["a7", "b5"],
      // One of the batters, who fields for the other side.
      ["a8", "a2"],
    ])
      await m.score({ batsman, wicket: "caught", fielder });
    expect(m.balls().slice(2).map((b) => b.fielder_id)).toEqual([
      "b2",
      "b3",
      "guest",
      "a2",
    ]);
  });

  it("in neither squad is kept as a team-mate of who scores", async () => {
    const m = await started();
    await m.ds.insert("team_players", [
      { id: "tc_scorer", team_id: "TC", user_id: ADMIN },
    ]);
    await m.score({ batsman: "a5", wicket: "caught", fielder: "c1" });
    expect(m.balls()[2]!.fielder_id).toBe("c1");
    await correct(m, { ...caught, p_batsman_id: "a6", p_fielder_id: "c1" });
    expect(m.balls()[0]!.fielder_id).toBe("c1");
  });

  it("who is nobody has no record of the match", async () => {
    const m = await started({ overs: 1 });
    await m.score({ batsman: "a5", wicket: "caught", fielder: "guest" });
    await m.score(...Array.from({ length: 9 }, () => ({})));
    expect((await m.replay.match()).status).toBe("completed");
    const records = m.ds.all("player_matches").map((r) => r.user_id);
    expect(records).toContain("a5");
    expect(records).not.toContain("guest");
  });

  it("of a corrected ball is one of the side or of the scorecard", async () => {
    const m = await started();
    for (const p_fielder_id of ["guest", "c1", "nobody", "a9"])
      await expect(
        correct(m, { ...caught, p_batsman_id: "a5", p_fielder_id }),
      ).rejects.toThrow("player_not_in_team");
    for (const p_fielder_id of ["b4", "a2"]) {
      await correct(m, { ...caught, p_batsman_id: "a5", p_fielder_id });
      expect(m.balls()[0]!.fielder_id).toBe(p_fielder_id);
    }
  });
});

it("a corrected ball keeps whom it named, whoever has left the squad", async () => {
  const m = await started();
  await m.score({ batsman: "a5", wicket: "caught", fielder: "b2" });
  for (const id of ["a5", "b2", m.bowler]) await m.goes(id);
  await correct(
    m,
    {
      p_batsman_id: "a5",
      p_bowler_id: m.bowler,
      p_is_wicket: true,
      p_dismissal_type: "caught",
      p_dismissed_player_id: "a5",
      p_fielder_id: "b2",
    },
    2,
  );
  expect(m.balls()[2]).toMatchObject({ runs_scored: 1, fielder_id: "b2" });
});

describe("whose side somebody is on costs", () => {
  /** The documents read by `act`, of the collections that tell. */
  async function reads(m: Match, act: () => Promise<unknown>) {
    const tables = ["team_players", "player_merges", SQUAD_LEAVERS];
    const read = () => tables.map((t) => m.ds.readsByTable[t] ?? 0);
    const before = read();
    await act();
    return read().map((n, i) => n - before[i]!);
  }
  const NOTHING = [0, 0, 0];
  const ONE_ROW = [1, 0, 0];

  it("one squad row for who comes in, nothing for who is on the scorecard", async () => {
    const m = await started();
    const bowl = (id: string) => reads(m, () => setCurrentBowler(m.ctx, "M", id));
    const bat = (a: string, b: string) =>
      reads(m, () => setCurrentBatsmen(m.ctx, "M", a, b));
    expect(await bowl("b4")).toEqual(ONE_ROW);
    expect(await bowl(m.bowler)).toEqual(NOTHING);
    expect(await bat("a5", "a1")).toEqual(ONE_ROW);
    expect(await bat("a1", "a5")).toEqual(NOTHING);
    expect(await reads(m, () => correct(m, { p_bowler_id: "b4" }))).toEqual(NOTHING);
    expect(await reads(m, () => correct(m, { p_bowler_id: "b6" }))).toEqual(ONE_ROW);
  });

  it("nothing for a ball, and one squad row for a wicket with a fielder", async () => {
    const m = await started();
    const ball = async (p_batsman_id: string, more: Partial<RecordBallArgs> = {}) => {
      await setCurrentBatsmen(m.ctx, "M", p_batsman_id, "a1");
      return reads(m, () =>
        recordBall(m.ctx, {
          p_match_id: "M",
          p_bowler_id: m.bowler,
          p_batsman_id,
          p_non_striker_id: "a1",
          ...more,
        }),
      );
    };
    const out = { p_is_wicket: true, p_dismissal_type: "caught" };
    expect(await ball("a5")).toEqual(NOTHING);
    expect(await ball("a5", { ...out, p_fielder_id: "b2" })).toEqual(ONE_ROW);
    expect(await ball("a6", { ...out, p_fielder_id: m.bowler })).toEqual(NOTHING);
    expect(await ball("a7", out)).toEqual(NOTHING);
  });
});
