import { describe, expect, it } from "vitest";
import type { LiveLastChange } from "~/lib/hooks/useLiveState";
import { newPlayerWords, otherScorerWords, refusedWords } from "../../../mobile/src/scoring/words";

describe("a change the server refused", () => {
  it("names it, says why, and what waits behind it", () => {
    expect(refusedWords("Four, Stone to Field", "Stone bowled the last over.", 4)).toEqual({
      what: "Four, Stone to Field",
      title: '"Four, Stone to Field" was not saved',
      text: "The server refused it: Stone bowled the last over. 3 changes after it wait for this.",
      after: "What you entered after it is sent now.",
    });
    expect(refusedWords("Bowler: Stone", "No such player", 2).text).toBe("The server refused it: No such player. 1 change after it waits for this.");
  });

  it("does without a reason, a name or anything behind it", () => {
    expect(refusedWords(null, null, 1)).toEqual({ what: "This change", title: '"This change" was not saved', text: "The server refused it.", after: null });
  });
});

describe("under a new player's name", () => {
  const said = (extra: Partial<Parameters<typeof newPlayerWords>[0]>) => newPlayerWords({ looking: false, twin: null, failed: false, others: false, team: "Lions", ...extra });

  it("says how sure it is that they are new, the most pressing first", () => {
    expect(said({})).toBe("They join Lions");
    expect(said({ others: true })).toBe("Only if none of the people above is them");
    expect(said({ others: true, failed: true })).toBe("Could not look for them. Only if they are new here.");
    expect(said({ others: true, failed: true, twin: "Sandeep Sir" })).toBe("Sandeep Sir is there already. Tap again if this is somebody else.");
    expect(said({ looking: true, failed: true })).toBe("Looking for them first");
  });
});

describe("what another scorer did", () => {
  const at = (minutes: number) => new Date(Date.parse("2026-10-17T12:00:00.000Z") + minutes * 60_000).toISOString();
  const by = (minutes: number, extra: Partial<LiveLastChange> = {}): LiveLastChange => ({ uid: "u2", name: "Asha Stone", at: at(minutes), ...extra });
  const score = (innings_number: number, last_ball_seq: number | null) => ({ innings_number, last_ball_seq });
  const words = (change: LiveLastChange, was: ReturnType<typeof score> | null, is: ReturnType<typeof score>, told: LiveLastChange | null = null) =>
    otherScorerWords({ change, was, is, told, nameOf: (id) => ({ p1: "Ravi", p2: "Noor" })[id] });

  it("says that they took a ball back, the first of an innings too", () => {
    expect(words(by(0), score(1, 14), score(1, 13))).toBe("Asha Stone took back the last ball");
    expect(words(by(0), score(2, 40), score(2, null))).toBe("Asha Stone took back the last ball");
    // Back over the innings break.
    expect(words(by(0, { name: " " }), score(2, null), score(1, 39))).toBe("Another scorer took back the last ball");
  });

  it("says once that they score too, and again after a quiet while", () => {
    expect(words(by(0), null, score(1, 14))).toBe("Asha Stone is scoring this match too");
    expect(words(by(1), score(1, 14), score(1, 15), by(0))).toBeNull();
    expect(words(by(3), score(1, 15), score(1, 16), by(1))).toBe("Asha Stone is scoring this match too");
    expect(words(by(1), score(1, 14), score(2, null), by(0, { uid: "u3" }))).toBe("Asha Stone is scoring this match too");
  });

  it("says what they corrected, whenever they do", () => {
    const correction = { kind: "swap_batters" as const, over: 4, ball: 4, from_id: "p1", to_id: "p2" };
    expect(words(by(1, { correction }), score(1, 15), score(1, 15), by(0))).toBe("Asha Stone swapped Ravi and Noor from 4.4 to the end of the innings");
  });
});
