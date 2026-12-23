import { describe, expect, it } from "vitest";
import { cn, textHas } from "./utils";

describe("cn", () => {
  it("joins class names", () => {
    expect(cn("foo", "bar")).toBe("foo bar");
  });

  it("ignores falsy values", () => {
    expect(cn("foo", false && "bar", undefined, null)).toBe("foo");
  });

  it("dedupes conflicting tailwind classes, keeping the last", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
  });

  it("merges conditional expressions", () => {
    const isActive = true;
    expect(cn("btn", isActive && "btn-active")).toBe("btn btn-active");
  });
});

import { deriveShortName, distinctShortName } from "./utils";

describe("deriveShortName", () => {
  it("takes the first three letters uppercased", () => {
    expect(deriveShortName("Riverside Warriors")).toBe("RIV");
  });

  it("ignores spaces and punctuation", () => {
    expect(deriveShortName("R.C. United")).toBe("RCU");
  });

  it("returns whatever exists for very short names", () => {
    expect(deriveShortName("FC")).toBe("FC");
  });

  it("handles empty strings", () => {
    expect(deriveShortName("")).toBe("");
  });
});

describe("distinctShortName", () => {
  it("is the plain short name while nobody has it", () => {
    expect(distinctShortName("Riverside Warriors", ["LIO", null])).toBe("RIV");
  });

  it("tells a second team of one first word apart", () => {
    expect(distinctShortName("Lions B", ["LIO"])).toBe("LB");
    expect(distinctShortName("Unity Kumar 11", ["uni"])).toBe("UK11");
    expect(distinctShortName("FCB Blue", ["FCB"])).toBe("FCBB");
  });

  it("takes more letters, then a number, for a one-word name", () => {
    expect(distinctShortName("Strikers", ["STR"])).toBe("STRI");
    expect(distinctShortName("Str", ["STR"])).toBe("STR2");
  });

  it("never runs over the five letters a scoreboard has", () => {
    const taken = ["ROY"];
    expect(
      distinctShortName("Royal Strikers Of The Old Town", taken).length,
    ).toBeLessThanOrEqual(5);
  });

  it("is empty for an empty name", () => {
    expect(distinctShortName("", ["LIO"])).toBe("");
  });
});

describe("textHas", () => {
  it("finds text in any case", () => {
    expect(textHas("Park Ground", "ground")).toBe(true);
    expect(textHas("Park Ground", "oval")).toBe(false);
    // A phone's keyboard begins each word with a capital.
    expect(textHas("park ground", "Park G")).toBe(true);
  });

  it("finds nothing in a stored value that is not text", () => {
    for (const value of [{ a: 1 }, ["ground"], 5, null, undefined]) {
      expect(textHas(value, "ground")).toBe(false);
    }
  });
});
