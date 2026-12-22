import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  recordBall,
  undoLastBall,
  setCurrentBatsmen,
  setCurrentBowler,
  endInnings,
  updateBall,
  startSuperOver,
  updateMatchSettings,
  reassignCurrentOverBowler,
} from "./mutations";
import { createServerClient } from "~/lib/firebase/server";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));
vi.mock("~/lib/match-cache", () => ({
  invalidateMatchCache: vi.fn(),
}));

vi.mock("~/lib/firebase/server", () => ({
  createServerClient: vi.fn(),
}));

describe("Scoring Security & Authorization Gate", () => {
  const dummyMatchId = "match-123";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks unauthenticated users from recording balls", async () => {
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({ data: { user: null } }),
      },
    } as never);

    const res = await recordBall({
      matchId: dummyMatchId,
      bowlerId: "p1",
      batsmanId: "p2",
      nonStrikerId: "p3",
      event: { runsScored: 1 },
    });

    expect(res.data).toBeNull();
    expect(res.error).toBe("You must be logged in to record scores");
  });

  it("passes on record_ball's refusal for users who can't score the match", async () => {
    // Scoring rights are checked inside the record_ball transaction
    // (see src/lib/firebase/rpc/record-ball-auth.test.ts); the action only
    // turns the refusal into a readable message.
    const from = vi.fn();
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "not_authorized", code: "42501" },
    });
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "attacker-id" } },
        }),
      },
      from,
      rpc,
    } as never);

    const res = await recordBall({
      matchId: dummyMatchId,
      bowlerId: "p1",
      batsmanId: "p2",
      nonStrikerId: "p3",
      event: { runsScored: 1 },
    });

    expect(rpc).toHaveBeenCalledWith(
      "record_ball",
      expect.objectContaining({ p_match_id: dummyMatchId }),
    );
    expect(from).not.toHaveBeenCalled();
    expect(res.data).toBeNull();
    expect(res.error).toContain("You do not have permission to score this match");
  });

  it("allows designated scorers in match_admins to record balls", async () => {
    const mockRpc = vi.fn().mockResolvedValueOnce({
      data: { match_completed: false },
      error: null,
    });

    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "scorer-1-id" } },
        }),
      },
      from: vi.fn().mockImplementation((table: string) => {
        if (table === "matches") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: {
                    created_by: "creator-id",
                    match_admins: ["scorer-1-id"],
                    club_id: null,
                    tournament_id: null,
                  },
                }),
              }),
            }),
          };
        }
        return {};
      }),
      rpc: mockRpc,
    } as never);

    const res = await recordBall({
      matchId: dummyMatchId,
      bowlerId: "p1",
      batsmanId: "p2",
      nonStrikerId: "p3",
      event: { runsScored: 4 },
    });

    expect(res.error).toBeNull();
    expect(mockRpc).toHaveBeenCalledWith("record_ball", expect.objectContaining({
      p_match_id: dummyMatchId,
      p_runs_scored: 4,
    }));
  });

  it("blocks unauthorized users from undoing balls", async () => {
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "attacker-id" } },
        }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: {
                created_by: "creator-id",
                match_admins: [],
                club_id: null,
              },
            }),
          }),
        }),
      }),
    } as never);

    const res = await undoLastBall(dummyMatchId);
    expect(res.data).toBeNull();
    expect(res.error).toContain("Only match administrators or designated scorers");
  });

  it("blocks unauthorized users from setting current batsmen or bowler", async () => {
    const from = vi.fn();
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "not_authorized", code: "42501" },
    });
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "attacker-id" } },
        }),
      },
      from,
      rpc,
    } as never);

    const res = await setCurrentBatsmen(dummyMatchId, "p1", "p2");
    // Checked inside the engine's transaction (record-ball-auth.test.ts).
    expect(rpc).toHaveBeenCalledWith(
      "set_current_batsmen",
      expect.objectContaining({ p_match_id: dummyMatchId }),
    );
    expect(from).not.toHaveBeenCalled();
    expect(res.error).toContain("Only match administrators or designated scorers");
  });

  it("blocks unauthorized users from updating match settings", async () => {
    // Checked inside the transaction (match-settings-action.test.ts).
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "not_authorized", code: "42501" },
    });
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "attacker-id" } },
        }),
      },
      rpc,
    } as never);

    const res = await updateMatchSettings(dummyMatchId, { oversPerInnings: 15 });
    expect(res.success).toBe(false);
    expect(res.error).toContain("Only match administrators or designated scorers");
    expect(rpc).toHaveBeenCalledWith(
      "change_match",
      expect.objectContaining({ p_match_id: dummyMatchId }),
    );
  });

  it("blocks unauthorized users from reassigning the current bowler", async () => {
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "attacker-id" } },
        }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { created_by: "creator-id", match_admins: [] },
            }),
          }),
        }),
      }),
    } as never);

    const res = await reassignCurrentOverBowler(dummyMatchId, "new-bowler-id");
    expect(res.success).toBe(false);
    expect(res.error).toContain("Only match administrators or designated scorers");
  });

  it("moves no ball to a bowler the engine refuses", async () => {
    const rpc = vi.fn(async (name: string) =>
      name === "set_current_bowler"
        ? { data: null, error: { message: "same_bowler_next_over" } }
        : { data: true, error: null },
    );
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "scorer-id" } },
        }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { created_by: "scorer-id", match_admins: [] },
            }),
          }),
        }),
      }),
      rpc,
    } as never);

    const res = await reassignCurrentOverBowler(dummyMatchId, "bowler-1");

    expect(res.success).toBe(false);
    expect(res.error).toContain("previous over");
    expect(rpc).not.toHaveBeenCalledWith(
      "reassign_over_bowler",
      expect.anything(),
    );
  });

  it("blocks unauthorized users from setting current bowler", async () => {
    const from = vi.fn();
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "not_authorized", code: "42501" },
    });
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "attacker-id" } },
        }),
      },
      from,
      rpc,
    } as never);

    const res = await setCurrentBowler(dummyMatchId, "bowler-1");
    // Checked inside the engine's transaction (record-ball-auth.test.ts).
    expect(rpc).toHaveBeenCalledWith(
      "set_current_bowler",
      expect.objectContaining({ p_match_id: dummyMatchId }),
    );
    expect(from).not.toHaveBeenCalled();
    expect(res.error).toContain("Only match administrators or designated scorers");
  });

  it("blocks unauthorized users from ending innings", async () => {
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "attacker-id" } },
        }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { created_by: "creator-id", match_admins: [] },
            }),
          }),
        }),
      }),
    } as never);

    const res = await endInnings(dummyMatchId);
    expect(res.data).toBeNull();
    expect(res.error).toContain("Only match administrators or designated scorers");
  });

  it("blocks unauthorized users from updating a ball", async () => {
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "attacker-id" } },
        }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { created_by: "creator-id", match_admins: [] },
            }),
          }),
        }),
      }),
    } as never);

    const res = await updateBall({
      matchId: dummyMatchId,
      ballId: "ball-1",
      runsScored: 2,
    });
    expect(res.data).toBeNull();
    expect(res.error).toContain("Only match administrators or designated scorers");
  });

  it("blocks unauthorized users from starting super over", async () => {
    vi.mocked(createServerClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: { id: "attacker-id" } },
        }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { created_by: "creator-id", match_admins: [] },
            }),
          }),
        }),
      }),
    } as never);

    const res = await startSuperOver(dummyMatchId);
    expect(res.data).toBeNull();
    expect(res.error).toContain("Only match administrators or designated scorers");
  });

  it("offers no action that sets the player of the match without a caller check", async () => {
    // Every export of a "use server" file can be called from a browser.
    const actions = await import("./mutations");
    expect(actions).not.toHaveProperty("autoAssignPlayerOfTheMatch");
  });
});
