import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("~/lib/match-cache", () => ({ invalidateMatchCache: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import { setBlock } from "~/lib/blocks/store";
import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { createMatch, getMatchScorers } from "./mutations";

let ds: MemoryDataSource;

beforeEach(() => {
  ds = new MemoryDataSource({
    users: [{ id: "u1", full_name: "Asha" }],
    teams: [
      { id: "t1", name: "Lions", short_name: "LIO", created_by: "u1" },
      { id: "t2", name: "Tigers", short_name: "TIG", created_by: "u1" },
      { id: "t3", name: "Strangers", created_by: "someone-else" },
    ],
  });
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      ({ id: "u1", email: null, phone: null, user_metadata: {} }) as AppUser,
  });
});

const base = {
  title: "",
  matchFormat: "T20" as const,
  oversPerInnings: 20,
  team1Id: "t1",
  team2Id: "t2",
};

describe("createMatch", () => {
  it("names the match after the teams and stores the match rules", async () => {
    const res = await createMatch({
      ...base,
      matchFormat: "T10",
      oversPerInnings: 10,
      ballsPerOver: 5,
      wicketsPerInnings: 7,
      wideRunsToBatsman: true,
      scheduledAt: "2026-10-17T10:00:00.000Z",
    });
    expect(res.error).toBeNull();
    const match = await ds.getById("matches", res.data!.id as string);
    expect(match).toMatchObject({
      title: "Lions vs Tigers",
      match_format: "T10",
      overs_per_innings: 10,
      balls_per_over: 5,
      wickets_per_innings: 7,
      wide_runs_to_batsman: true,
      wide_counts_as_ball_faced: false,
      noball_extras_to_batsman: false,
      status: "scheduled",
      team1_snapshot: { id: "t1", name: "Lions", short_name: "LIO" },
      team2_snapshot: { id: "t2", name: "Tigers", short_name: "TIG" },
    });
  });

  it("stores the rules that a match before had switched off or on", async () => {
    const made = async (more: object) =>
      ds.getById("matches", (await createMatch({ ...base, ...more })).data!.id as string);
    expect(
      await made({ freeHit: false, noBallCountsAsBallFaced: false, maxBallsPerOver: 8, lastManStands: true }),
    ).toMatchObject({ free_hit: false, noball_counts_as_ball_faced: false, max_balls_per_over: 8, last_man_stands: true });
    // Not said, they are on: nothing is stored that says otherwise.
    expect(await made({})).toMatchObject({ free_hit: null, noball_counts_as_ball_faced: null });
    expect((await createMatch({ ...base, freeHit: "no" as never })).error).toMatch(/free hit/);
  });

  it("keeps a title the user typed", async () => {
    const res = await createMatch({ ...base, title: "  Final  " });
    const match = await ds.getById("matches", res.data!.id as string);
    expect(match?.title).toBe("Final");
    expect(match?.balls_per_over).toBe(6);
  });

  it("rejects out-of-range rules before writing", async () => {
    expect((await createMatch({ ...base, oversPerInnings: 0 })).error).toMatch(
      /overs/i,
    );
    expect((await createMatch({ ...base, ballsPerOver: 13 })).error).toMatch(
      /balls per over/i,
    );
    expect(
      (await createMatch({ ...base, wicketsPerInnings: 0 })).error,
    ).toMatch(/wickets/i);
    expect(await ds.query("matches", [])).toHaveLength(0);
  });

  it("still refuses an opponent the user does not manage", async () => {
    const res = await createMatch({ ...base, team2Id: "t3" });
    expect(res.error).toMatch(/opponent/i);
  });
});

describe("createMatch in someone else's tournament", () => {
  const confirm = (teamId: string) =>
    ds.insert("tournament_registrations", [
      {
        id: `reg-${teamId}`,
        tournament_id: "tour",
        team_id: teamId,
        status: "confirmed",
      },
    ]);

  beforeEach(async () => {
    await ds.insert("tournaments", [
      {
        id: "tour",
        name: "Summer Cup",
        created_by: "someone-else",
        club_id: null,
      },
    ]);
  });

  it("refuses a team that is not confirmed against one that is", async () => {
    await confirm("t3");
    const res = await createMatch({
      ...base,
      team1Id: "t1",
      team2Id: "t3",
      tournamentId: "tour",
    });
    expect(res.data).toBeNull();
    expect(res.error).toBe("Team 1 is not registered in this tournament.");
    expect(await ds.query("matches", [])).toHaveLength(0);
  });

  it("lets a confirmed team's captain schedule a match against another", async () => {
    await confirm("t1");
    await confirm("t3");
    const res = await createMatch({
      ...base,
      team1Id: "t1",
      team2Id: "t3",
      tournamentId: "tour",
    });
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({ tournament_id: "tour", created_by: "u1" });
  });
});

describe("createMatch in a club's tournament", () => {
  beforeEach(async () => {
    await ds.insert("clubs", [
      { id: "c1", name: "Riverside CC", owner_id: "u1" },
      { id: "c2", name: "Hillside CC", owner_id: "u1" },
    ]);
    await ds.insert("tournaments", [
      {
        id: "league",
        name: "Club league",
        created_by: "u1",
        club_id: "c1",
        season_id: "s2026",
        last_man_stands: true,
        golden_ball: true,
      },
    ]);
    await ds.insert("tournament_registrations", [
      { id: "r1", tournament_id: "league", team_id: "t1", status: "confirmed" },
      { id: "r2", tournament_id: "league", team_id: "t2", status: "confirmed" },
    ]);
  });

  it("takes the tournament's club, season and special rules", async () => {
    const res = await createMatch({
      ...base,
      tournamentId: "league",
      clubId: "c2",
      seasonId: "other-season",
      lastManStands: false,
      goldenBall: false,
    });
    expect(res.error).toBeNull();
    expect(await ds.getById("matches", res.data!.id as string)).toMatchObject({
      tournament_id: "league",
      club_id: "c1",
      season_id: "s2026",
      last_man_stands: true,
      golden_ball: true,
    });
  });

  it("stores no club for a tournament that has none", async () => {
    await ds.update("tournaments", "league", {
      club_id: null,
      season_id: null,
      last_man_stands: null,
      golden_ball: null,
    });
    const res = await createMatch({
      ...base,
      tournamentId: "league",
      clubId: "c2",
      lastManStands: true,
    });
    expect(res.error).toBeNull();
    expect(await ds.getById("matches", res.data!.id as string)).toMatchObject({
      club_id: null,
      season_id: null,
      last_man_stands: false,
      golden_ball: false,
    });
  });
});

/** Values a server action can be sent that no form makes. */
const NOT_TEXT: [string, unknown][] = [
  ["an object", { a: 1 }],
  ["a list", ["x"]],
  ["a number", 5],
  ["a date", new Date(0)],
  ["a map", new Map([["a", 1]])],
];

describe("createMatch: what it is sent", () => {
  const send = (fields: Record<string, unknown>) =>
    createMatch({ ...base, ...fields } as Parameters<typeof createMatch>[0]);
  const refused = async (fields: Record<string, unknown>) => {
    const res = await send(fields);
    expect(res.data).toBeNull();
    expect(ds.all("matches")).toEqual([]);
    return res.error;
  };

  it.each(NOT_TEXT)("stores no match whose text is %s", async (_, value) => {
    for (const field of [
      "title",
      "venue",
      "umpire1Name",
      "umpire2Name",
      "scheduledAt",
      "seasonId",
      "tournamentId",
      "clubId",
      "matchFormat",
      "team1Id",
    ]) {
      expect(await refused({ [field]: value }), field).toEqual(
        expect.any(String),
      );
    }
  });

  it("stores no match whose rules are not numbers, or yes or no", async () => {
    for (const fields of [
      { maxBallsPerOver: { a: 1 } },
      { maxBallsPerOver: "8" },
      { maxBallsPerOver: 1.5 },
      { ballsPerOver: "6" },
      { oversPerInnings: "20" },
      { oversPerInnings: 100_000 },
      { wideRunsToBatsman: { a: 1 } },
      { wideCountsAsBallFaced: "yes" },
      { noballExtrasToBatsman: [] },
      { lastManStands: {} },
      { goldenBall: 1 },
      { matchFormat: "T99" },
    ]) {
      expect(await refused(fields), JSON.stringify(fields)).toEqual(
        expect.any(String),
      );
    }
  });

  it("says which text is too long, and how long it may be", async () => {
    const long = "x".repeat(301);
    expect(await refused({ title: long })).toBe(
      "Keep the title to 300 characters",
    );
    expect(await refused({ venue: long })).toBe(
      "Keep the venue to 300 characters",
    );
    expect(await refused({ umpire1Name: long })).toBe(
      "Keep the umpire's name to 120 characters",
    );
  });

  it("refuses a start that is no date, or not in any cricket season", async () => {
    for (const scheduledAt of ["soon", "+275760-01-01T00:00:00.000Z"]) {
      expect(await refused({ scheduledAt })).toBe("Pick a date and time");
    }
  });

  it("takes no details at all as missing, not as an error of ours", async () => {
    for (const sent of [null, undefined, "x", 5]) {
      const res = await createMatch(sent as never);
      expect(res).toEqual({ data: null, error: expect.any(String) });
    }
  });

  it("keeps the details people do send", async () => {
    const res = await send({
      venue: "  Park ground, पुणे ",
      umpire1Name: "Dar",
      umpire2Name: null,
      seasonId: "",
      scheduledAt: "2026-10-17T10:00:00+05:30",
      maxBallsPerOver: null,
      lastManStands: true,
    });
    expect(res.error).toBeNull();
    expect(await ds.getById("matches", res.data!.id as string)).toMatchObject({
      venue: "Park ground, पुणे",
      umpire1_name: "Dar",
      umpire2_name: null,
      season_id: null,
      scheduled_at: "2026-10-17T04:30:00.000Z",
      max_balls_per_over: null,
      last_man_stands: true,
    });
  });
});

describe("who scored a match with them and scores the next one too", () => {
  beforeEach(async () => {
    await ds.insert("users", [
      { id: "per", full_name: "Per Dal" },
      { id: "noor", full_name: "Noor Iqbal" },
      { id: "stranger", full_name: "Somebody Else" },
      { id: "guest", full_name: "Guest", is_placeholder: true },
      { id: "gone", full_name: "Former player", is_former: true },
    ]);
    await ds.insert("matches", [
      { id: "last", status: "completed", created_by: "u1", match_admins: ["u1", "per", "noor", "guest", "gone"] },
      { id: "theirs", status: "completed", created_by: "stranger", match_admins: ["stranger", "per"] },
      { id: "helped", status: "completed", created_by: "stranger", match_admins: ["u1", "per"] },
    ]);
  });
  /** Who scores the match that was made, or why it was not. */
  const scorers = async (scorerIds: string[], scorersOf: string | undefined = "last") => {
    const { data, error } = await createMatch({ ...base, scorerIds, scorersOf });
    return error ?? (await ds.getById("matches", data!.id as string))!.match_admins;
  };
  const NOT_WITH_YOU = "Somebody here did not score the last match with you. Take them off and try again.";

  it("may do so from the first moment", async () => {
    expect(await scorers(["per", "noor"])).toEqual(["u1", "per", "noor"]);
    // Each once, and whoever makes it does in any case.
    expect(await scorers(["per", "u1", "per"])).toEqual(["u1", "per"]);
    expect(await scorers([])).toEqual(["u1"]);
    // Whoever made that one scored it too.
    expect(await scorers(["stranger", "per"], "helped")).toEqual(["u1", "stranger", "per"]);
  });

  it("also when their own right to score that match came from their club", async () => {
    await ds.insert("clubs", [{ id: "home", name: "Riverside CC", owner_id: "u1" }]);
    await ds.insert("matches", [{ id: "ours", status: "completed", created_by: "noor", match_admins: ["noor"], club_id: "home" }]);
    expect(await scorers(["noor"], "ours")).toEqual(["u1", "noor"]);
  });

  it("is nobody who did not score with them, and then no match is made", async () => {
    const before = ds.all("matches").length;
    expect(await scorers(["per", "stranger"])).toBe(NOT_WITH_YOU);
    // Without an account nobody scores, nor once theirs is deleted.
    expect(await scorers(["guest"])).toBe(NOT_WITH_YOU);
    expect(await scorers(["gone"])).toBe(NOT_WITH_YOU);
    // A match that others scored says nothing, nor one that is not there.
    expect(await scorers(["per"], "theirs")).toBe(NOT_WITH_YOU);
    expect(await scorers(["per"], "nowhere")).toBe(NOT_WITH_YOU);
    expect((await createMatch({ ...base, scorerIds: ["per"] })).error).toBe(NOT_WITH_YOU);
    expect(ds.all("matches")).toHaveLength(before);
  });

  it("is nobody who blocked them: it says whom to take off, not why", async () => {
    await setBlock(ds, "per", "u1", true);
    expect(await scorers(["noor", "per"])).toBe("Per Dal cannot be added. Take them off and try again.");
    expect(await scorers(["noor"])).toEqual(["u1", "noor"]);
  });

  it("come from a match that says whose tournament it was", async () => {
    await ds.update("matches", "helped", { tournament_id: "cup" });
    expect((await getMatchScorers("helped")).data).toMatchObject({ createdBy: { id: "stranger" }, matchAdmins: [{ id: "u1" }, { id: "per" }], tournamentId: "cup" });
    expect((await getMatchScorers("last")).data!.tournamentId).toBeNull();
  });

  it("is a list of people, and no long one", async () => {
    const TOO_MANY = "Choose up to 20 people who score it too";
    for (const sent of ["per", [5], [{ id: "per" }], Array(21).fill("per")]) {
      expect(await scorers(sent as never)).toBe(TOO_MANY);
    }
  });

  it("is asked about once: sent again after a lost answer, it is the match that was made", async () => {
    const sent = { ...base, scorerIds: ["per"], scorersOf: "last" };
    const make = () => createMatch(sent, "1766000000000_ab12cd3");
    const first = await make();
    await setBlock(ds, "per", "u1", true);
    expect((await make()).data!.id).toBe(first.data!.id);
  });

  it("scores the match also when a first try, whose answer was lost, did not name them yet", async () => {
    const make = (more: object = {}) => createMatch({ ...base, ...more }, "1766000000000_ab12cd3");
    const id = (await make()).data!.id as string;
    expect((await make({ scorerIds: ["per", "noor"], scorersOf: "last" })).data!.id).toBe(id);
    expect((await ds.getById("matches", id))!.match_admins).toEqual(["u1", "per", "noor"]);
    // Nobody comes in this way who could not before.
    expect((await make({ scorerIds: ["stranger"], scorersOf: "last" })).data!.id).toBe(id);
    expect((await ds.getById("matches", id))!.match_admins).toEqual(["u1", "per", "noor"]);
  });
});
