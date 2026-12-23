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
import { getClubMembers } from "./club-members";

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

beforeEach(() => {
  ds = new MemoryDataSource({
    users: [
      { id: "sec", full_name: "Secretary" },
      { id: "bat", full_name: "Batter", email: "batter@example.com" },
      { id: "left", full_name: "Left Long Ago" },
      { id: "passer", full_name: "Passer By" },
    ],
    clubs: [
      { id: OPEN, name: "Unity CC", owner_id: "sec", is_public: true },
      { id: PRIVATE, name: "Quiet CC", owner_id: "sec", is_public: false },
    ],
    club_memberships: [
      member("m1", OPEN, "bat"),
      member("m2", OPEN, "left", { status: "inactive" }),
      member("m3", PRIVATE, "bat"),
    ],
  });
});

const names = async (clubId: string) =>
  (await getClubMembers(clubId))?.members.map((m) => m.user?.full_name) ?? null;

describe("a club's members, for the phone apps", () => {
  it("shows a public club's present members to anybody", async () => {
    look(null);
    expect(await names(OPEN)).toEqual(["Batter"]);
  });

  it("shows a private club's only to its owner and members", async () => {
    look(null);
    expect(await names(PRIVATE)).toBeNull();
    look("passer");
    expect(await names(PRIVATE)).toBeNull();
    look("bat");
    expect(await names(PRIVATE)).toEqual(["Batter"]);
    look("sec");
    expect(await names(PRIVATE)).toEqual(["Batter"]);
  });

  it("gives its admins everyone, anybody else a page and more on request", async () => {
    await ds.insert(
      "club_memberships",
      Array.from({ length: 120 }, (_, i) => member(`x${i}`, OPEN, `user${i}`)),
    );
    const got = async (shown?: number) => {
      const page = await getClubMembers(OPEN, shown);
      return [page?.members.length, page?.more];
    };
    look(null);
    expect(await got()).toEqual([100, true]);
    expect(await got(200)).toEqual([121, false]);
    expect(await got("many" as never)).toEqual([100, true]);
    look("sec");
    expect(await got()).toEqual([121, false]);
  });

  it("carries no contact details", async () => {
    look("sec");
    expect(JSON.stringify(await getClubMembers(OPEN))).not.toContain("@");
  });

  it("is nothing for a club that is not there, or not an id", async () => {
    look("sec");
    expect(await getClubMembers("650e8400-e29b-41d4-a716-446655440009")).toBeNull();
    expect(await getClubMembers("../users")).toBeNull();
    expect(await getClubMembers({ $ne: 1 } as never)).toBeNull();
  });
});
