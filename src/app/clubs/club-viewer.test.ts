// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const state: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => state.client,
}));

import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import {
  getClubFigures,
  getClubViewer,
  setClubVisibility,
  setCurrentSeason,
} from "./club-viewer";

const OPEN = "650e8400-e29b-41d4-a716-446655440001";
const PRIVATE = "650e8400-e29b-41d4-a716-446655440002";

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

const member = (id: string, club_id: string, user_id: string, more = {}) => ({
  id,
  club_id,
  user_id,
  role: "member",
  status: "active",
  joined_at: "2026-11-01T00:00:00.000Z",
  ...more,
});

const match = (id: string, runs: number, more = {}) => ({
  id,
  club_id: OPEN,
  status: "completed",
  team1_id: "t1",
  team2_id: "t2",
  team1_snapshot: { id: "t1", name: "Unity Firsts" },
  team2_snapshot: { id: "t2", name: "Unity Seconds" },
  scheduled_at: "2026-11-15T04:00:00.000Z",
  summary_runs: runs,
  summary_wickets: 7,
  best_innings_runs: runs,
  best_innings: { runs, wickets: 7, overs: 20, team_id: "t1" },
  ...more,
});

beforeEach(() => {
  ds = new MemoryDataSource({
    users: [
      { id: "sec", full_name: "Secretary" },
      { id: "helper", full_name: "Helper" },
      { id: "bat", full_name: "Batter" },
    ],
    clubs: [
      { id: OPEN, name: "Unity CC", owner_id: "sec", is_public: true },
      { id: PRIVATE, name: "Quiet CC", owner_id: "sec", is_public: false },
    ],
    club_memberships: [
      member("m1", OPEN, "bat"),
      member("m2", OPEN, "helper", { role: "admin" }),
      member("m3", OPEN, "left", { status: "inactive" }),
    ],
    club_invitations: [
      { id: "i1", club_id: OPEN, email: "first@example.com", status: "pending", created_at: "2026-12-01T00:00:00.000Z" },
      { id: "i2", club_id: OPEN, email: "second@example.com", status: "pending", created_at: "2026-12-02T00:00:00.000Z" },
      { id: "i3", club_id: OPEN, email: "in@example.com", status: "accepted", created_at: "2026-12-03T00:00:00.000Z" },
      { id: "i4", club_id: OPEN, email: "late@example.com", status: "pending", expires_at: "2026-01-01T00:00:00.000Z" },
    ],
    club_seasons: [
      { id: "s1", club_id: OPEN, name: "2025", is_current: true },
      { id: "s2", club_id: OPEN, name: "2026", is_current: false },
      { id: "s3", club_id: PRIVATE, name: "2026", is_current: false },
    ],
    matches: [match("a", 140), match("b", 171), match("c", 99, { club_id: PRIVATE })],
    innings: [],
  });
});

describe("who is looking at a club, for the phone apps", () => {
  it("knows a visitor, a member, an admin and the owner", async () => {
    const who = async (id: string | null) => {
      look(id);
      const v = await getClubViewer(OPEN);
      return v && [v.isMember, v.isAdmin, v.isOwner];
    };
    expect(await who(null)).toEqual([false, false, false]);
    expect(await who("bat")).toEqual([true, false, false]);
    expect(await who("helper")).toEqual([true, true, false]);
    expect(await who("sec")).toEqual([false, true, true]);
  });

  it("counts the present members", async () => {
    look(null);
    expect((await getClubViewer(OPEN))?.members).toBe(2);
  });

  it("shows open invitations to admins only", async () => {
    look("bat");
    expect((await getClubViewer(OPEN))?.invites).toEqual([]);
    look("helper");
    expect((await getClubViewer(OPEN))?.invites.map((i) => i.id)).toEqual(["i2", "i1"]);
  });

  it("is nothing for a private club, or what is not an id", async () => {
    look("bat");
    expect(await getClubViewer(PRIVATE)).toBeNull();
    expect(await getClubViewer("../users")).toBeNull();
    expect(await getClubViewer({ $ne: 1 } as never)).toBeNull();
  });
});

describe("a club in figures", () => {
  it("adds up its matches and names the team of the highest total", async () => {
    look(null);
    expect(await getClubFigures(OPEN)).toMatchObject({
      totalMatches: 2,
      totalRuns: 311,
      totalWickets: 14,
      highestTeamScore: { runs: 171, wickets: 7, teamName: "Unity Firsts" },
    });
  });

  it("is nothing without matches, or for a private club", async () => {
    look("bat");
    expect(await getClubFigures(PRIVATE)).toBeNull();
    look("sec");
    expect(await getClubFigures(PRIVATE)).toMatchObject({ totalMatches: 1 });
    await ds.update("matches", "c", { club_id: OPEN });
    expect(await getClubFigures(PRIVATE)).toBeNull();
  });
});

describe("a club's settings that only the app has", () => {
  it("are for its admins", async () => {
    for (const who of [null, "bat"]) {
      look(who);
      expect((await setClubVisibility(OPEN, false)).error).toMatch(/admins/);
      expect((await setCurrentSeason(OPEN, "s2")).error).toMatch(/admins/);
    }
    expect((await ds.getById("clubs", OPEN))?.is_public).toBe(true);
    expect((await ds.getById("club_seasons", "s2"))?.is_current).toBe(false);
  });

  it("make the club private and public again", async () => {
    look("helper");
    expect(await setClubVisibility(OPEN, false)).toEqual({ error: null });
    expect((await ds.getById("clubs", OPEN))?.is_public).toBe(false);
    expect((await setClubVisibility(OPEN, "yes" as never)).error).toBeTruthy();
    expect(await setClubVisibility(OPEN, true)).toEqual({ error: null });
    expect((await ds.getById("clubs", OPEN))?.is_public).toBe(true);
  });

  it("make one season the current one, of the same club", async () => {
    look("sec");
    expect(await setCurrentSeason(OPEN, "s2")).toEqual({ error: null });
    expect((await ds.getById("club_seasons", "s1"))?.is_current).toBe(false);
    expect((await ds.getById("club_seasons", "s2"))?.is_current).toBe(true);
    expect((await setCurrentSeason(OPEN, "s3")).error).toMatch(/no longer/);
    expect((await ds.getById("club_seasons", "s3"))?.is_current).toBe(false);
  });
});
