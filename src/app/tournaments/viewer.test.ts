// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { catchUpTable, getTournamentViewer } from "./viewer";

const CUP = "650e8400-e29b-41d4-a716-446655440001";
const OPEN = "650e8400-e29b-41d4-a716-446655440002";

let ds: MemoryDataSource;

/** Who is looking; null for a visitor. */
function look(id: string | null) {
  state.client = serverClientFor({
    ds,
    db: null,
    getUser: async () =>
      id
        ? ({ id, email: null, phone: null, user_metadata: {} } as AppUser)
        : null,
  });
}

beforeEach(() => {
  ds = new MemoryDataSource({
    users: ["org", "adm", "cap", "plr"].map((id) => ({ id, full_name: id })),
    clubs: [{ id: "club", name: "Valley Club", owner_id: "own" }],
    club_memberships: [
      { id: "m1", club_id: "club", user_id: "adm", role: "admin", status: "active" },
      { id: "m2", club_id: "club", user_id: "plr", role: "member", status: "active" },
    ],
    club_seasons: [
      { id: "s1", club_id: "club", name: "Summer", created_at: "2026-01-01T00:00:00Z" },
      { id: "s2", club_id: "other", name: "Not ours", created_at: "2026-02-01T00:00:00Z" },
    ],
    tournaments: [
      { id: CUP, name: "Valley Cup", created_by: "org", club_id: "club" },
      { id: OPEN, name: "Open Cup", created_by: "org", club_id: null },
    ],
    teams: [
      { id: "lions", name: "Lions", created_by: "cap", captain_id: "cap" },
      { id: "tigers", name: "Tigers", created_by: "org", captain_id: "org" },
    ],
    team_players: [{ id: "tp1", team_id: "lions", user_id: "plr" }],
  });
});

describe("what the phone apps ask of a tournament's page", () => {
  it("tells an organiser, with the club's seasons", async () => {
    look("org");
    expect(await getTournamentViewer(CUP)).toEqual({
      organiser: true,
      teams: [],
      seasons: [{ id: "s1", name: "Summer" }],
    });
    look("adm");
    expect((await getTournamentViewer(CUP))?.organiser).toBe(true);
    look("org");
    expect((await getTournamentViewer(OPEN))?.seasons).toEqual([]);
  });

  it("gives anyone else the teams they run, and no more", async () => {
    look("cap");
    const seen = await getTournamentViewer(CUP);
    expect(seen).toMatchObject({ organiser: false, seasons: [] });
    expect(seen?.teams.map((t) => t.id)).toEqual(["lions"]);
    // In the squad and in the club, but running neither.
    look("plr");
    expect(await getTournamentViewer(CUP)).toEqual({ organiser: false, teams: [], seasons: [] });
  });

  it("answers nothing to a visitor, and for what is no tournament", async () => {
    look(null);
    expect(await getTournamentViewer(CUP)).toBeNull();
    look("org");
    expect(await getTournamentViewer("650e8400-e29b-41d4-a716-446655440099")).toBeNull();
    expect(await getTournamentViewer("../users/org")).toBeNull();
    expect(await getTournamentViewer({ $ne: 1 } as unknown as string)).toBeNull();
  });
});

describe("a points table that missed a result", () => {
  beforeEach(async () => {
    await ds.insert("tournament_registrations", ["lions", "tigers"].map((team) => ({ id: `r-${team}`, tournament_id: OPEN, team_id: team, status: "confirmed" })));
    await ds.insert("tournament_standings", ["lions", "tigers"].map((team) => ({ id: `s-${team}`, tournament_id: OPEN, team_id: team, matches_played: 0, points: 0, updated_at: "2026-05-01T08:00:00.000Z" })));
    await ds.insert("matches", [{
      id: "m1", title: "Lions vs Tigers", tournament_id: OPEN, status: "completed", team1_id: "lions", team2_id: "tigers",
      winning_team_id: "lions", result_type: "win", actual_end_time: "2026-05-02T12:00:00.000Z",
    }]);
  });
  const points = async () => {
    const rows = await ds.query("tournament_standings", [{ field: "tournament_id", op: "==", value: OPEN }]);
    return Object.fromEntries(rows.map((r) => [r.team_id, r.points]));
  };

  it("is brought up to date once, whoever sees it", async () => {
    look(null);
    expect(await catchUpTable(OPEN)).toBe(true);
    expect(await points()).toEqual({ lions: 2, tigers: 0 });
    expect(await catchUpTable(OPEN)).toBe(false);
    expect(await catchUpTable("nothing")).toBe(false);
  });

  it("has not missed a league's final, which it does not count", async () => {
    look(null);
    await catchUpTable(OPEN);
    await ds.update("tournaments", OPEN, { tournament_format: "league" });
    await ds.insert("matches", [{
      id: "final", title: "Final: Lions vs Tigers", tournament_id: OPEN, status: "completed", stage: "knockout", round: 1, team1_id: "lions", team2_id: "tigers",
      winning_team_id: "tigers", result_type: "win", actual_end_time: "2099-05-03T12:00:00.000Z",
    }]);
    expect(await catchUpTable(OPEN)).toBe(false);
    expect(await points()).toEqual({ lions: 2, tigers: 0 });
  });
});
