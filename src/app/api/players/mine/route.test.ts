// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
const db = { auth: { getUser } };
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: vi.fn(async () => db),
}));
const readMyPlayers = vi.fn();
vi.mock("~/lib/firebase/my-players-read", () => ({
  readMyPlayers: (...args: unknown[]) => readMyPlayers(...args),
}));

import { GET } from "./route";

const PLAYER = {
  id: "u1",
  name: "Rahul Patil",
  username: null,
  teams: 3,
  latest: ["Sunday A"],
};

describe("GET /api/players/mine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    getUser.mockResolvedValue({ data: { user: { id: "me" } } });
    readMyPlayers.mockResolvedValue({ data: [PLAYER], error: null });
  });

  it("refuses a visitor who is not signed in, without reading anything", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const res = await GET();
    expect(res.status).toBe(401);
    expect(readMyPlayers).not.toHaveBeenCalled();
  });

  it("answers the session's own players, never cached", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ players: [PLAYER] });
    expect(readMyPlayers).toHaveBeenCalledWith(db, "me");
  });

  it("says so when they could not be read", async () => {
    readMyPlayers.mockResolvedValue({ data: null, error: "unavailable" });
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "Your players could not be read",
    });
  });
});
