import { describe, expect, it } from "vitest";
import { AUTO_RULE_GROUPS, AUTO_RULE_IDS } from "~/components/overlay/auto-graphics";
import { contrastRatio, OVERLAY_THEMES } from "~/components/overlay/overlay-themes";
import { scenePatchOf } from "~/lib/overlay-state";
import { alike, COLOUR_PAIRS, colourOf, coloursName, lookPicture, OWN_TWO, ruleWords, teamPairs, THE_LOOKS } from "./choices";

const team = (name: string, primary_color: string | null = null, secondary_color: string | null = null) => ({ id: name.toLowerCase(), name, primary_color, secondary_color });

describe("the ready pairs of colours", () => {
  it("are eight, each with a name of its own, and can be read from the boundary", () => {
    expect(COLOUR_PAIRS).toHaveLength(8);
    expect(new Set(COLOUR_PAIRS.map((p) => p.name)).size).toBe(8);
    expect(new Set(COLOUR_PAIRS.map((p) => p.id)).size).toBe(8);
    for (const { name, colours } of COLOUR_PAIRS) {
      expect(contrastRatio(colours.primary, colours.accent), name).toBeGreaterThanOrEqual(4.5);
      // Stored as they are.
      expect(scenePatchOf({ type: "SET_COLOURS", colours }, 0)).toEqual({ colours });
    }
  });
});

describe("a team's own pair", () => {
  it("is its main colour, with the second one on it", () => {
    expect(teamPairs([team("Lions", "#0F4C81", "#FFB020"), team("Hawks", "#ffffff", "#d4142a")])).toEqual([
      { id: "lions", name: "Lions", colours: { primary: "#0f4c81", accent: "#ffb020" } },
      { id: "hawks", name: "Hawks", colours: { primary: "#ffffff", accent: "#d4142a" } },
    ]);
  });

  it("gets black or white in place of a second colour that is not there or is lost on the first", () => {
    expect(teamPairs([team("Lions", "#0f4c81")])[0]!.colours).toEqual({ primary: "#0f4c81", accent: "#ffffff" });
    expect(contrastRatio(...(Object.values(teamPairs([team("Lions", "#facc15", "#fde68a")])[0]!.colours) as [string, string]))).toBeGreaterThan(4.5);
    // Only a second one: that is the one there is.
    expect(teamPairs([team("Lions", null, "#d4142a")])[0]!.colours.primary).toBe("#d4142a");
  });

  it("is not made up", () => {
    expect(teamPairs([team("Lions"), null, undefined, team("Hawks", "blue")])).toEqual([]);
  });
});

describe("a colour's code", () => {
  it("is taken as people type it", () => {
    for (const typed of ["#0f4c81", "0F4C81", " #0F4C81 "]) expect(colourOf(typed), typed).toBe("#0f4c81");
    expect(colourOf("#fc0")).toBe("#ffcc00");
  });

  it("is none while it is half typed", () => {
    for (const typed of ["", "#", "#0f4c", "blue", "#0f4c81a"]) expect(colourOf(typed), typed).toBeNull();
  });
});

describe("what the colours in use are called", () => {
  const pairs = [...teamPairs([team("Lions", "#7f1d1d", "#facc15")]), ...COLOUR_PAIRS];
  it("says the look's own, a team, a ready pair, or one's own two", () => {
    expect(coloursName(null, pairs)).toBe(THE_LOOKS);
    expect(coloursName({ primary: "#7F1D1D", accent: "#facc15" }, pairs)).toBe("Lions");
    expect(coloursName(COLOUR_PAIRS[3]!.colours, pairs)).toBe(COLOUR_PAIRS[3]!.name);
    expect(coloursName({ primary: "#123456", accent: "#fedcba" }, pairs)).toBe(OWN_TWO);
  });

  it("tells when two are too much alike", () => {
    expect(alike({ primary: "#0f4c81", accent: "#1d5a90" })).toBe(true);
    expect(alike({ primary: "#0f4c81", accent: "#ffb020" })).toBe(false);
  });
});

it("has a picture of each look there is, by its id", () => {
  for (const { id } of OVERLAY_THEMES) expect(lookPicture(id)).toMatch(new RegExp(`^/overlay/looks/${id}\\.webp\\?v=\\d+$`));
});

describe("what comes by itself, in words", () => {
  it("has a short title for each rule, and what it shows under it", () => {
    for (const id of AUTO_RULE_IDS) {
      const { title, note } = ruleWords(id);
      expect(title.length, title).toBeLessThanOrEqual(24);
      expect(title).not.toContain(":");
      if (note) expect(note[0], note).toBe(note[0]!.toUpperCase());
    }
    expect(ruleWords("between_overs")).toEqual({ title: "Between overs", note: "The pair, the bowler, the chase" });
    expect(ruleWords("sting_four")).toEqual({ title: "Four", note: null });
  });

  it("has every rule in one group", () => {
    expect(AUTO_RULE_GROUPS.flatMap((g) => g.ids).sort()).toEqual([...AUTO_RULE_IDS].sort());
  });
});
