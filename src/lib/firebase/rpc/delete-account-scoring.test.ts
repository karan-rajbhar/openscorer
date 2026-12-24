/**
 * A match goes on when somebody in it deletes their account: at the crease,
 * bowling, in the squad, among its scorers, or who made it. Every ball counts
 * as it would have, also from a phone that has not heard of it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { FORMER_PLAYER } from "~/lib/former-player";
import type { Doc } from "../datasource";
import { legacySnapshot, type BallSpec } from "../scoring/__fixtures__/golden";
import type { OversRow } from "../scorecard";
import { UID, WHO, wholeAccount } from "./__fixtures__/whole-account";
import { deleteAccount, finishDeletion } from "./delete-account";
import { recordBall, setCurrentBatsmen } from "./scoring";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T10:00:00.000Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

const nothing = async () => undefined;
type World = Awaited<ReturnType<typeof wholeAccount>>;
const goes = async ({ ds, db }: World, uid: string) => {
  const ctx = { ds, db, deletePhotos: nothing, deleteSignIn: nothing };
  await deleteAccount(ctx, uid);
  await finishDeletion(ctx, uid);
};
/** All that is kept of the match, with their name as it stands afterwards. */
const kept = async ({ side }: World) =>
  JSON.parse(JSON.stringify(await legacySnapshot(side.view, "M")).split(WHO.name).join(FORMER_PLAYER)) as Record<string, string[]>;
/** Everybody's record of the match (the second innings has an id of its own each time). */
const records = ({ raw }: World) => {
  const second = raw.all("innings").find((i) => i.match_id === "M" && i.innings_number === 2)!.id;
  return JSON.parse(JSON.stringify(raw.all("player_matches").filter((r) => r.match_id === "M")).split(second).join("I2")) as Doc[];
};
const live = ({ raw }: World) => raw.all("live_state").find((d) => d.id === "M")! as Doc & { refs: { names: Record<string, string> }; last_change: Doc };

/** The rest of the match: they bat on and are out, bowl, take a catch, and end it. */
const REST: BallSpec[][] = [
  [{ runs: 1 }, { runs: 4 }, { runs: 1 }, { runs: 0 }],
  [{ bowler: "b4", runs: 2 }, { batsman: UID, nonStriker: "a2", wicket: "bowled" }, { runs: 1 }, { extras: 1, extraType: "wide" }, { runs: 0 }, { runs: 0 }, { runs: 1 }],
  [{ bowler: UID, runs: 1 }, { runs: 0 }, { wicket: "lbw" }, { runs: 4 }, { runs: 0 }, { runs: 1 }],
  [{ bowler: "a3", runs: 0 }, { wicket: "caught", fielder: UID }, { runs: 2 }, { runs: 0 }, { runs: 1 }, { runs: 0 }],
];

describe("a match one of its players goes out of", () => {
  it("is scored to its end by the others, as if nothing had happened", async () => {
    const stays = await wholeAccount();
    stays.side.ctx.uid = "co";
    for (const balls of REST) await stays.score("M", ...balls);
    const whole = await kept(stays);
    expect(whole.matches![0]).toContain('"status":"completed"');

    // Whenever it is that they go.
    for (let after = 0; after < REST.length; after++) {
      const its = await wholeAccount();
      its.side.ctx.uid = "co";
      its.side.ctx.scorerName = "Mina Holt";
      for (const [i, balls] of REST.entries()) {
        if (i === after) await goes(its, UID);
        await its.score("M", ...balls);
      }
      const played = await kept(its);
      for (const table of ["innings", "batting_performances", "bowling_performances", "fall_of_wickets", "partnerships", "ball_by_ball"]) {
        expect(played[table], `${table}, gone after ${after}`).toEqual(whole[table]);
      }
      expect(JSON.parse(played.live_state![0]!)).toEqual(JSON.parse(whole.live_state![0]!));
      expect(JSON.stringify(live(its))).not.toContain(WHO.name);
      expect(records(its)).toEqual(records(stays));
      expect(records(its).map((r) => r.user_id)).toContain(UID);
    }
  });

  it("takes the next ball as a phone entered it before it heard", async () => {
    const its = await wholeAccount();
    const { ds, db } = its;
    const balls = () => (its.raw.all("overs") as unknown as OversRow[]).filter((o) => o.innings_id === "INN1").flatMap((o) => o.balls);
    const { score, seq } = { score: { p_match_id: "M", p_batsman_id: UID, p_non_striker_id: "a2", p_runs_scored: 4 }, seq: balls().at(-1)!.seq };
    const bowler = balls().at(-1)!.bowler_id!;
    await goes(its, UID);
    const basis = { innings: 1, balls: 2, runs: 3, wickets: 0 };
    await setCurrentBatsmen({ ds, db, uid: "co" }, "M", UID, "a2");
    await recordBall({ ds, db, uid: "co", clientActionId: "queued-1", basis } as never, { ...score, p_bowler_id: bowler } as never);
    expect(balls().at(-1)).toMatchObject({ seq: seq + 1, batsman_id: UID, runs_scored: 4 });
    expect(live(its)).toMatchObject({ total_runs: 7, refs: { names: { [UID]: FORMER_PLAYER } } });
  });

  it("lets them in from the bench, whom a phone still has in its squad", async () => {
    const its = await wholeAccount();
    const { raw } = its;
    // A bowler and a batter who have done nothing yet, in their sides' squads only.
    for (const uid of ["b4", "a9"]) await goes(its, uid);
    const squad = raw.all("team_players").map((r) => r.user_id);
    expect(squad).not.toContain("b4");
    its.side.ctx.uid = "co";
    await its.score("M", { batsman: UID, nonStriker: "a2", wicket: "bowled" }, { batsman: "a9", nonStriker: "a2", bowler: "b4", runs: 1 });
    expect(live(its)).toMatchObject({ total_runs: 4 });
    const names = Object.values(live(its).refs.names);
    expect(names.filter((n) => n === FORMER_PLAYER)).toHaveLength(2);
  });
});
