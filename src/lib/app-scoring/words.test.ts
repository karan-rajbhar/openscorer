import { describe, expect, it } from "vitest";
import { discardWords, refusedWords } from "../../../mobile/src/scoring/words";

describe("a change the server refused", () => {
  it("names it, says why, and what waits behind it", () => {
    expect(refusedWords("Four, Stone to Field", "Stone bowled the last over.", 4)).toEqual({
      title: "“Four, Stone to Field” was not saved",
      text: "The server refused it: Stone bowled the last over. 3 changes after it wait for this.",
    });
    expect(refusedWords("Bowler: Stone", "No such player", 2).text).toBe("The server refused it: No such player. 1 change after it waits for this.");
  });

  it("does without a reason or a name", () => {
    expect(refusedWords(null, null, 1)).toEqual({ title: "“A change” was not saved", text: "The server refused it." });
  });

  it("says what discarding it does", () => {
    expect(discardWords(1)).toBe("It will not be on the scorecard.");
    expect(discardWords(3)).toBe("It will not be on the scorecard. What you entered after it is sent now.");
  });
});
