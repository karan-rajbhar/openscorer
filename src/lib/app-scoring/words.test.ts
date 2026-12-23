import { describe, expect, it } from "vitest";
import { refusedWords } from "../../../mobile/src/scoring/words";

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
