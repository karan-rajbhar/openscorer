import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";

const mocks = vi.hoisted(() => ({ ds: null as unknown, viewer: vi.fn() }));
vi.mock("~/lib/firebase/client", () => ({
  createClient: () => serverClientFor({ ds: mocks.ds as MemoryDataSource, db: null, getUser: async () => null }),
}));
vi.mock("../../../mobile/src/bridge/call-action", () => ({ callAction: () => mocks.viewer }));
vi.mock("@tanstack/react-query", () => ({}));
vi.mock("~/lib/auth", () => ({}));

import { loadClub } from "../../../mobile/src/data/club";

beforeEach(() => {
  mocks.viewer.mockReset().mockResolvedValue(null);
  mocks.ds = new MemoryDataSource({
    clubs: [{ id: "open", name: "Open CC", is_public: true }, { id: "quiet", name: "Quiet CC", is_public: false }],
    teams: [], matches: [], tournaments: [], club_seasons: [], club_hall_of_fame: [],
  });
});

describe("a club's page", () => {
  it("is there for everybody, and nobody is asked who they are", async () => {
    expect(await loadClub("open")).toMatchObject({ club: { name: "Open CC" }, matches: 0 });
    expect(mocks.viewer).not.toHaveBeenCalled();
  });

  it("says that a private club is for its members, not that there is none", async () => {
    expect(await loadClub("quiet")).toBe("private");
    expect(await loadClub("gone")).toBeNull();
    mocks.viewer.mockResolvedValue({ isMember: true });
    expect(await loadClub("quiet")).toMatchObject({ club: { name: "Quiet CC" } });
  });

  it("does not take a server that did not answer for a no", async () => {
    mocks.viewer.mockRejectedValue(new Error("Could not reach the server"));
    await expect(loadClub("quiet")).rejects.toThrow("Could not reach the server");
  });
});
