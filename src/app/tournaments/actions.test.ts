import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  updateTournament,
  deleteTournament,
  refreshTournamentStandings,
} from "./actions";

vi.mock("server-only", () => ({}));

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock("~/lib/firebase/server", () => ({
  createServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

vi.mock("~/lib/firebase/user-profile", () => ({
  ensureUserProfile: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("Tournament Server Actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("updateTournament", () => {
    it("fails when user is unauthenticated", async () => {
      mockGetUser.mockResolvedValueOnce({ data: { user: null } });
      const res = await updateTournament("t-1", new FormData());
      expect(res).toEqual({ error: "You must be logged in" });
    });

    it("fails when user is not tournament creator or club admin", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-random" } },
      });

      // Mock checkTournamentAdminAuth: created_by is different and no club
      mockFrom.mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({
            single: vi.fn().mockResolvedValueOnce({
              data: { created_by: "u-creator", club_id: null },
            }),
          }),
        }),
      });

      const res = await updateTournament("t-1", new FormData());
      expect(res).toEqual({
        error:
          "Only tournament organizers or club admins can edit this tournament",
      });
    });

    it("updates tournament when user is tournament creator", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-creator" } },
      });

      // Mock checkTournamentAdminAuth: created_by matches user
      const mockTournCheck = vi.fn().mockResolvedValueOnce({
        data: { created_by: "u-creator", club_id: "club-1" },
      });
      // Mock fetch currentTourn
      const mockTournClub = vi.fn().mockResolvedValueOnce({
        data: { club_id: "club-1" },
      });
      const mockUpdate = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockResolvedValueOnce({ error: null }),
      });

      mockFrom
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({ single: mockTournCheck }),
          }),
        })
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({ single: mockTournClub }),
          }),
        })
        .mockReturnValueOnce({ update: mockUpdate });

      const fd = new FormData();
      fd.set("name", "Summer Super Cup");
      fd.set("tournament_format", "league");
      fd.set("venue", "Lord's");
      fd.set("is_public", "false");

      const res = await updateTournament("t-1", fd);
      expect(res).toEqual({ success: true });
      // A form that does not ask about the special rules (Manage) leaves
      // them as they are. Visibility is never taken from it.
      const patch = mockUpdate.mock.calls[0]![0] as Record<string, unknown>;
      expect(patch).not.toHaveProperty("last_man_stands");
      expect(patch).not.toHaveProperty("golden_ball");
      expect(patch).not.toHaveProperty("is_public");
    });
  });

  describe("deleteTournament", () => {
    it("deletes tournament when user is authorized", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-creator" } },
      });

      // Mock checkTournamentAdminAuth
      const mockTournCheck = vi.fn().mockResolvedValueOnce({
        data: { created_by: "u-creator", club_id: "club-1" },
      });
      const mockTournData = vi.fn().mockResolvedValueOnce({
        data: { club_id: "club-1" },
      });
      const mockDelete = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockResolvedValueOnce({ error: null }),
      });

      mockFrom
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({ single: mockTournCheck }),
          }),
        })
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({ single: mockTournData }),
          }),
        })
        .mockReturnValueOnce({ delete: mockDelete });
      mockRpc
        .mockResolvedValueOnce({ data: 0, error: null })
        .mockResolvedValueOnce({ data: null, error: null });

      const res = await deleteTournament("t-1");
      expect(res).toEqual({ success: true });
      expect(mockRpc).toHaveBeenCalledWith("delete_unplayed_fixtures", {
        p_tournament_id: "t-1",
      });
      // Its auction goes with it.
      expect(mockRpc).toHaveBeenCalledWith("delete_auction", {
        p_tournament_id: "t-1",
      });
    });
  });

  describe("refreshTournamentStandings", () => {
    it("calls recalculate_tournament_standings RPC for authorized user", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-creator" } },
      });

      mockFrom.mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({
            single: vi.fn().mockResolvedValueOnce({
              data: { created_by: "u-creator", club_id: null },
            }),
          }),
        }),
      });

      mockRpc.mockResolvedValueOnce({ error: null });

      const res = await refreshTournamentStandings("t-1");
      expect(res).toEqual({ success: true });
      expect(mockRpc).toHaveBeenCalledWith(
        "recalculate_tournament_standings",
        { p_tournament_id: "t-1" }
      );
    });
  });
});
