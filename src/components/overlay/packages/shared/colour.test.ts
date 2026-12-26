import { describe, expect, it } from "vitest";
import { alike, contrast, hexOf, lchOf, mix, sideColours, tone, type SideColours } from "./colour";

const MANY = ["#000000", "#ffffff", "#0f4c81", "#ffb020", "#d4142a", "#19e0b4", "#f7d117", "#7c3aed", "#84cc16", "#808080"];

describe("a colour made lighter and darker", () => {
  it("comes back as it went in", () => {
    for (const hex of MANY) expect(hexOf(lchOf(hex))).toBe(hex);
  });

  it("stays the colour it is, and is one a screen has", () => {
    for (const hex of ["#0f4c81", "#d4142a", "#f7d117", "#15803d"]) {
      const { h, l } = lchOf(hex);
      for (const by of [-0.2, 0.1]) {
        const made = lchOf(tone(hex, by));
        expect(Math.abs(((made.h - h + 540) % 360) - 180)).toBeLessThan(4);
        expect(made.l).toBeCloseTo(l + by, 1);
      }
    }
    expect(tone("#ffffff", 0.3)).toBe("#ffffff");
    expect(tone("#111111", -0.5)).toBe("#000000");
  });

  it("is mixed on the way from one to the other", () => {
    expect([mix("#0f4c81", "#ffb020", 0), mix("#0f4c81", "#ffb020", 1)]).toEqual(["#0f4c81", "#ffb020"]);
    expect(lchOf(mix("#000000", "#ffffff", 0.5)).l).toBeCloseTo(0.5, 2);
  });
});

describe("what the two sides go by", () => {
  const OWN: [SideColours, SideColours] = [
    { main: "#1d4ed8", trim: "#ffd166" },
    { main: "#c8102e", trim: "#ffffff" },
  ];
  const sides = (one: [string | null, string | null] | null, two: [string | null, string | null] | null) => {
    const team = (c: typeof one) => c && { primary: c[0], secondary: c[1] };
    return sideColours({ team_colors: { team1: team(one), team2: team(two) } }, OWN);
  };

  it("their own colours, else the look's", () => {
    expect(sideColours(null, OWN)).toEqual(OWN);
    expect(sideColours({ team_colors: null }, OWN)).toEqual(OWN);
    expect(sides(["#15803d", "#facc15"], ["#ea580c", "#111827"])).toEqual([
      { main: "#15803d", trim: "#facc15" },
      { main: "#ea580c", trim: "#111827" },
    ]);
  });

  it("one colour alone gets another that shows on it; what is no colour is none", () => {
    expect(sides(["#15803d", null], [null, "#facc15"])).toEqual([
      { main: "#15803d", trim: "#ffffff" },
      { main: "#facc15", trim: "#101828" },
    ]);
    expect(sides(["green", null], null)).toEqual(OWN);
    expect(sides(["#1e3a8a", "#1f3b8c"], ["#facc15", null])[0]).toEqual({ main: "#1e3a8a", trim: "#ffffff" });
  });

  it("two of a colour: team 2 plays in its other one", () => {
    expect(sides(["#dc2626", "#ffffff"], ["#d4142a", "#111827"])[1]).toEqual({ main: "#111827", trim: "#d4142a" });
    // Both all in blue: one of the look's own.
    expect(sides(["#0f2a5c", null], ["#14305f", "#0f2f6b"])[1].main).toBe("#ffffff");
    expect(sides(["#ffffff", "#0f2a5c"], ["#f8fafc", "#f1f5f9"])[1].main).toBe("#101828");
  });

  it("who has chosen none makes way", () => {
    // The look's red for team 2 would be team 1's.
    expect(sides(["#d4142a", "#ffffff"], null)[1]).toEqual(OWN[0]);
    // The look's blue for team 1 would be team 2's.
    expect(sides(null, ["#2563eb", "#ffffff"])).toEqual([OWN[1], { main: "#2563eb", trim: "#ffffff" }]);
  });

  it("whatever they chose, nobody takes one for the other", () => {
    for (const a of MANY) for (const b of MANY) for (const c of MANY) {
      const [one, two] = sides([a, b], [c, a]);
      expect(alike(one.main, two.main), `${a} ${b} ${c}`).toBe(false);
      expect(alike(one.main, one.trim), `${a} ${b}`).toBe(false);
    }
    expect(alike("#7f1d1d", "#dc2626")).toBe(false);
    expect(alike("#dc2626", "#ea580c")).toBe(true);
    expect(contrast("#ffffff", "#000000")).toBe(21);
  });
});
