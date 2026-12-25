import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { AppUser } from "./auth-types";
import { MemoryDataSource } from "./datasource";
import {
  canManageTeam,
  clubRoleOf,
  isClubAdminOf,
  mayScore,
  organises,
  readClubAdmin,
} from "./permissions";
import {
  canDeleteMatch,
  isClubAdmin,
  isMatchAdmin,
  isTournamentOrganiser,
} from "./rpc/auth-helpers";
import { serverClientFor } from "./server-client";
import {
  mayDeleteMatch,
  mayDeleteTeam,
  mayScoreMatch,
  type MatchRights,
  type RightsReads,
} from "./who-may";

/** Everyone who can stand in some relation to a club, a cup and its matches. */
const PEOPLE = [
  "club-owner",
  "club-admin",
  "second-owner",
  "member",
  "left-admin",
  "other-club-owner",
  "cup-creator",
  "match-creator",
  "scorer",
  "streamer",
  "captain",
  "vice",
  "team-creator",
  "stranger",
];

const member = (user_id: string, role: string, status = "active") => ({
  id: `${user_id}-in-c1`,
  club_id: "c1",
  user_id,
  role,
  status,
});

const match = (id: string, club_id: string | null, tournament_id: string | null) => ({
  id,
  created_by: "match-creator",
  match_admins: ["scorer"],
  match_streamers: ["streamer"],
  club_id,
  tournament_id,
});

const MATCHES = [
  match("friendly", null, null),
  match("club-match", "c1", null),
  match("cup-match", null, "cup"),
  match("cup-match-of-its-club", "c1", "cup"),
  match("cup-match-of-another-club", "c2", "cup"),
  match("cup-gone", null, "no-such-cup"),
];

const tables = () =>
  new MemoryDataSource({
    clubs: [
      { id: "c1", owner_id: "club-owner" },
      { id: "c2", owner_id: "other-club-owner" },
    ],
    club_memberships: [
      member("club-admin", "admin"),
      member("second-owner", "owner"),
      member("member", "member"),
      member("left-admin", "admin", "inactive"),
    ],
    tournaments: [
      { id: "cup", created_by: "cup-creator", club_id: "c1" },
      { id: "open-cup", created_by: "cup-creator", club_id: null },
    ],
    teams: [
      {
        id: "t1",
        created_by: "team-creator",
        captain_id: "captain",
        vice_captain_id: "vice",
        club_id: "c1",
      },
    ],
    matches: MATCHES,
  });

const clientOver = (ds: MemoryDataSource, uid: string) =>
  serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      ({ id: uid, email: null, phone: null, user_metadata: {} }) as AppUser,
  });

/** The people `ask` says yes to. */
async function allowed(ask: (person: string) => Promise<boolean>) {
  const out: string[] = [];
  for (const person of PEOPLE) if (await ask(person)) out.push(person);
  return out;
}

const CLUB = ["club-owner", "club-admin", "second-owner"];

describe("who may do what", () => {
  const ds = tables();

  it("a club: its owner and its active owners and admins", async () => {
    expect(await allowed((p) => isClubAdmin(ds, "c1", p))).toEqual(CLUB);
    expect(
      await allowed((p) => readClubAdmin(clientOver(ds, p), "c1", p)),
    ).toEqual(CLUB);
    expect(
      await allowed((p) => isClubAdminOf(clientOver(ds, p), "c1", p)),
    ).toEqual(CLUB);
    expect(
      await allowed(
        async (p) => (await clubRoleOf(clientOver(ds, p), "c1", p)) === "admin",
      ),
    ).toEqual(CLUB);
  });

  it("a tournament: its creator and whoever runs its club", async () => {
    for (const [id, who] of [
      ["cup", [...CLUB, "cup-creator"]],
      ["open-cup", ["cup-creator"]],
      ["no-such-cup", []],
    ] as const) {
      expect(await allowed((p) => isTournamentOrganiser(ds, id, p))).toEqual(who);
      expect(await allowed((p) => organises(clientOver(ds, p), id, p))).toEqual(
        who,
      );
    }
  });

  it("a team: who leads it and whoever runs its club", async () => {
    expect(
      await allowed((p) => canManageTeam(clientOver(ds, p), "t1", p)),
    ).toEqual([...CLUB, "captain", "vice", "team-creator"]);
  });

  it("deleting a team: whoever made it or runs its club, not who only leads it", async () => {
    const team = (await ds.getById("teams", "t1")) as MatchRights | null;
    expect(
      await allowed((p) => mayDeleteTeam(team, p, (c) => isClubAdmin(ds, c, p))),
    ).toEqual([...CLUB, "team-creator"]);
  });

  it.each([
    ["friendly", ["match-creator"]],
    ["club-match", [...CLUB, "match-creator"]],
    ["cup-match", [...CLUB, "cup-creator", "match-creator"]],
    ["cup-match-of-its-club", [...CLUB, "cup-creator", "match-creator"]],
    [
      "cup-match-of-another-club",
      [...CLUB, "other-club-owner", "cup-creator", "match-creator"],
    ],
    ["cup-gone", ["match-creator"]],
  ])("%s: the same people everywhere", async (id, mayDelete) => {
    const row = MATCHES.find((m) => m.id === id)!;
    expect(await allowed((p) => canDeleteMatch(ds, id, p))).toEqual(mayDelete);
    // Its scorers may score it, not delete it; its streamers neither.
    const scores = PEOPLE.filter((p) => mayDelete.includes(p) || p === "scorer");
    expect(await allowed((p) => isMatchAdmin(ds, id, p))).toEqual(scores);
    expect(
      await allowed((p) => mayScore(clientOver(ds, p), row, p)),
    ).toEqual(scores);
  });

  describe("when the database does not answer", () => {
    const down = async (): Promise<never> => {
      throw new Error("unavailable");
    };
    const cupMatch = { club_id: "c2", tournament_id: "cup" };
    const reads = (over: Partial<RightsReads>): RightsReads => ({
      runsClub: async () => false,
      tournament: async () => ({ created_by: "p", club_id: null }),
      ...over,
    });

    it("one yes is enough, whichever check failed", async () => {
      expect(await mayScoreMatch(cupMatch, "p", reads({ runsClub: down }))).toBe(
        true,
      );
      expect(
        await mayDeleteMatch(
          cupMatch,
          "p",
          reads({ runsClub: async () => true, tournament: down }),
        ),
      ).toBe(true);
    });

    it("without a yes it is an error, never a no", async () => {
      await expect(
        mayScoreMatch(cupMatch, "q", reads({ runsClub: down })),
      ).rejects.toThrow("unavailable");
      await expect(
        mayScoreMatch(cupMatch, "q", reads({ tournament: down })),
      ).rejects.toThrow("unavailable");
    });

    it("whoever runs its club is not asked about its tournament (every ball)", async () => {
      const tournament = vi.fn(async () => null);
      expect(
        await mayScoreMatch(
          cupMatch,
          "p",
          reads({ runsClub: async () => true, tournament }),
        ),
      ).toBe(true);
      expect(tournament).not.toHaveBeenCalled();
    });

    it("the creator and the scorers need no other read", async () => {
      const none = { runsClub: down, tournament: down };
      const m = { ...cupMatch, created_by: "a", match_admins: ["b"] };
      expect(await mayScoreMatch(m, "a", none)).toBe(true);
      expect(await mayScoreMatch(m, "b", none)).toBe(true);
    });
  });
});
