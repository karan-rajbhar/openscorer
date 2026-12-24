// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// The phone app downloads this file itself, with its token and no cookie.
vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "~/lib/firebase/datasource";

const from = vi.hoisted(() => ({
  memory: null as unknown,
  authorization: null as string | null,
}));
vi.mock("next/headers", () => ({
  headers: () =>
    Promise.resolve(
      new Headers(
        from.authorization ? { authorization: from.authorization } : {},
      ),
    ),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock("~/lib/firebase/admin", () => ({
  getAdminAuth: vi.fn(),
  getAdminFirestore: vi.fn(),
}));
vi.mock("~/lib/firebase/datasource-admin", () => ({
  AdminDataSource: function AdminDataSource() {
    return from.memory;
  },
}));
vi.mock("~/lib/firebase/session", () => ({
  sessionCookieValue: () => undefined,
  getUserFromSessionCookie: () => Promise.resolve(null),
  // "owner.id.token" is the owner's.
  getUserFromIdToken: (token: string) =>
    Promise.resolve(
      token.startsWith("gone") ? null : { id: token.split(".")[0] },
    ),
}));

import { GET } from "./route";

const status = async (club: string, token?: string) => {
  from.authorization = token ? `Bearer ${token}` : null;
  const res = await GET(new Request(`http://x/clubs/${club}/stats.csv`), {
    params: Promise.resolve({ id: club }),
  });
  return res.status;
};

describe("GET /clubs/[id]/stats.csv from the phone app", () => {
  beforeEach(() => {
    from.memory = new MemoryDataSource({
      clubs: [
        { id: "open", name: "Open CC", owner_id: "owner", is_public: true },
        { id: "quiet", name: "Quiet CC", owner_id: "owner", is_public: false },
      ],
      club_memberships: [{ id: "m1", club_id: "quiet", user_id: "member" }],
      matches: [],
      leaderboards: [],
    });
  });

  it("gives a private club's figures to its owner and members only, by their token", async () => {
    expect(await status("quiet", "owner.id.token")).toBe(200);
    expect(await status("quiet", "member.id.token")).toBe(200);
    expect(await status("quiet", "stranger.id.token")).toBe(404);
    expect(await status("quiet", "gone.id.token")).toBe(404);
    expect(await status("quiet")).toBe(404);
  });

  it("gives anybody those of an open club", async () => {
    expect(await status("open")).toBe(200);
    expect(await status("open", "stranger.id.token")).toBe(200);
  });
});
