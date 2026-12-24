import { describe, expect, it } from "vitest";
import { crestLetters } from "../../../mobile/src/ui/crest-letters";

describe("the letters in the mark of a team without a logo", () => {
  it("tell two teams apart whose codes begin alike", () => {
    expect(crestLetters("Day Herons", "DAY")).toBe("DH");
    expect(crestLetters("Day Swifts", "DAYS")).toBe("DS");
  });

  it("are its code when that has no more, and of a name in one word the first two", () => {
    expect(crestLetters("Harbour Kites", "hk ")).toBe("HK");
    expect(crestLetters("Tigers", "TIG")).toBe("TI");
    expect(crestLetters("Rovers", null)).toBe("RO");
  });

  it("are letters or numbers", () => {
    expect(crestLetters("Lions (B)", "LIO")).toBe("LB");
    expect(crestLetters("Lion's Den 2", "LION")).toBe("L2");
    expect(crestLetters("?", null)).toBe("?");
  });
});
