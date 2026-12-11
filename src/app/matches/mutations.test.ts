import { describe, expect, it, vi } from "vitest";
import { friendlyError, ERROR_MESSAGES, isRefusal } from "./errors";

vi.mock("server-only", () => ({}));
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: "u1" } }, error: null })),
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(async () => ({
            data: {
              id: "m1",
              created_by: "u1",
              match_admins: [],
              club_id: null,
              tournament_id: null,
            },
            error: null,
          })),
        })),
      })),
      update: vi.fn(() => ({
        eq: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn(() => ({ data: { id: "m1" }, error: null })),
          })),
        })),
      })),
    })),
  })),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));
vi.mock("~/lib/match-cache", () => ({
  invalidateMatchCache: vi.fn(),
}));

describe("mutations error formatting", () => {
  it("translates direct error keys into user-friendly messages", () => {
    expect(friendlyError("awaiting_new_batsman")).toBe(
      "Select the new batsman before scoring the next ball.",
    );
    expect(friendlyError("bowler_not_set")).toBe(
      "Select a bowler before scoring the next ball.",
    );
    expect(friendlyError("same_bowler_next_over")).toBe(
      "This bowler just bowled the previous over. Choose a different bowler.",
    );
    expect(friendlyError("player_not_in_batting_team")).toBe(
      "Selected player is not on the batting team.",
    );
    expect(friendlyError("player_already_out")).toBe(
      "That batsman is already dismissed.",
    );
    expect(friendlyError("too_many_batsmen")).toBe(
      "All 11 batsmen have already batted.",
    );
    expect(friendlyError("match_not_live")).toBe("The match is not live.");
    expect(friendlyError("nothing_to_undo")).toBe("Nothing to undo.");
    expect(friendlyError("not_authorized")).toBe(
      "You do not have permission to score this match.",
    );
  });

  it("extracts error keys quoted in Postgres exception messages", () => {
    const pgError =
      'new row for relation "ball_by_ball" violates check constraint "same_bowler_next_over"';
    expect(friendlyError(pgError)).toBe(
      "This bowler just bowled the previous over. Choose a different bowler.",
    );

    const pgError2 = 'error: "striker_mismatch" at character 42';
    expect(friendlyError(pgError2)).toBe(
      "The batters at the crease had changed, perhaps on another phone.",
    );
  });

  it("tells a refusal by the engine's rules from a connection failure", () => {
    // Raw codes and their wording alike: the replay route sees the wording.
    for (const refused of [
      "striker_mismatch",
      "scored_elsewhere",
      friendlyError("scored_elsewhere"),
      friendlyError("non_striker_mismatch"),
      friendlyError("awaiting_new_batsman"),
      friendlyError("bowler_not_set"),
    ]) {
      expect(isRefusal(refused)).toBe(true);
    }
    for (const transient of [
      "fetch failed",
      friendlyError("fetch failed"),
      friendlyError("statement timeout"),
      "10 ABORTED: Too much contention on these documents.",
      "Failed to record delivery",
      "",
    ]) {
      expect(isRefusal(transient)).toBe(false);
    }
  });

  it("extracts error keys from multiline Postgres error outputs", () => {
    const multiline =
      "awaiting_new_batsman\nCONTEXT: PL/pgSQL function record_ball() line 42";
    expect(friendlyError(multiline)).toBe(
      "Select the new batsman before scoring the next ball.",
    );
  });

  it("handles Postgres constraint and conflict errors gracefully", () => {
    const conflictError =
      "there is no unique or exclusion constraint matching the ON CONFLICT specification";
    expect(friendlyError(conflictError)).toBe(
      "A scoring synchronization issue occurred. Please refresh the match and try again.",
    );

    const dupKeyError =
      'duplicate key value violates unique constraint "batting_performances_innings_user_unique"';
    expect(friendlyError(dupKeyError)).toBe(
      "This player already has a record in this innings.",
    );

    const fkError =
      'insert or update on table "matches" violates foreign key constraint "matches_team1_id_fkey"';
    expect(friendlyError(fkError)).toBe(
      "The referenced player, team, or match could not be found.",
    );
  });

  it("returns raw message unchanged when no translation exists", () => {
    const unmapped = "Network connection failed";
    expect(friendlyError(unmapped)).toBe("Network connection failed");
  });

  it("contains expected error dictionary entries", () => {
    expect(Object.keys(ERROR_MESSAGES)).toContain("awaiting_new_batsman");
    expect(Object.keys(ERROR_MESSAGES)).toContain("bowler_not_set");
    expect(Object.keys(ERROR_MESSAGES)).toContain("same_bowler_next_over");
    expect(Object.keys(ERROR_MESSAGES)).toContain("striker_mismatch");
    expect(Object.keys(ERROR_MESSAGES)).toContain("non_striker_mismatch");
  });
});

describe("updateMatchSettings error handling", () => {
  it("rejects invalid overs per innings", async () => {
    const { updateMatchSettings } = await import("./mutations");
    const res = await updateMatchSettings("invalid-id", {
      oversPerInnings: 0,
    });
    expect(res.error).toMatch(/overs per innings must be at least 1/i);
  });
});

describe("multi-scorer management actions", () => {
  it("rejects adding empty email or user ID", async () => {
    const { addMatchScorer } = await import("./mutations");
    const res = await addMatchScorer("m1", "   ");
    expect(res.success).toBe(false);
  });

  it("handles removeMatchScorer when match creator is target", async () => {
    const { removeMatchScorer } = await import("./mutations");
    const res = await removeMatchScorer("m1", "u1");
    // Creator cannot be removed or auth error handled
    expect(res.success).toBe(false);
  });

  it("handles searchScorers for short and valid queries", async () => {
    const { searchScorers } = await import("./mutations");
    const shortRes = await searchScorers("a");
    expect(shortRes.data).toEqual([]);

    const emptyRes = await searchScorers("   ");
    expect(emptyRes.data).toEqual([]);
  });
});


