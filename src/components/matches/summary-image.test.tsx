import { describe, it, expect, vi } from "vitest";

import { COLORS } from "~/lib/canvas";
import { drawSummary, drawSummaryPortrait } from "./summary-image";
import type { MatchExportSummary } from "~/lib/match-report";

describe("drawSummary", () => {
  const mockSummary: MatchExportSummary = {
    title: "T20 Championship Final",
    format: "T20 · 20 ov",
    venue: "Melbourne Cricket Ground",
    playedAt: "18 Oct 2026, 19:30",
    live: false,
    result: "Royal Tigers won by 18 runs",
    on: null,
    matchUrl: "https://cricket.app/matches/match-124",
    playerOfTheMatch: "Virat Kohli",
    team1: {
      name: "Royal Tigers",
      shortName: "RTG",
      scoreLine: "178/5 (20.0)",
      batters: [
        { name: "Virat Kohli", runs: 82, balls: 53, notOut: true, sr: "154.7" },
        { name: "Rohit Sharma", runs: 45, balls: 28, notOut: false, sr: "160.7" },
      ],
      bowlers: [
        { name: "Rashid Khan", overs: "4.0", runs: 24, wickets: 3, econ: "6.00" },
      ],
      bowlingSide: "Coastal Kings",
      lost: false,
    },
    team2: {
      name: "Coastal Kings",
      shortName: "CKS",
      scoreLine: "160/9 (20.0)",
      batters: [
        { name: "Steve Smith", runs: 52, balls: 41, notOut: false, sr: "126.8" },
      ],
      bowlers: [
        { name: "Mohammed Shami", overs: "4.0", runs: 28, wickets: 2, econ: "7.00" },
      ],
      bowlingSide: "Royal Tigers",
      lost: true,
    },
  };

  type Drawn = { text: string; x: number; y: number; width: number; color: unknown };
  /** A canvas on which a letter is 8 wide at the result's 19; `drawn` gets each text, its place, its width and its colour. */
  const canvas = (drawn: Drawn[]) => {
    const ctx = {
      font: "19px",
      fillStyle: "" as unknown,
      createLinearGradient: vi.fn(() => ({
        addColorStop: vi.fn(),
      })),
      createRadialGradient: vi.fn(() => ({
        addColorStop: vi.fn(),
      })),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn((text: string, x: number, y: number) => {
        drawn.push({ text: String(text), x, y, width: ctx.measureText(text).width, color: ctx.fillStyle });
      }),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      bezierCurveTo: vi.fn(),
      translate: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      roundRect: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      measureText: vi.fn((text: string) => ({
        width: (text.length * 8 * parseFloat(ctx.font.match(/[\d.]+(?=px)/)![0])) / 19,
      })),
      set strokeStyle(_: unknown) {},
      set lineWidth(_: unknown) {},
      set lineCap(_: unknown) {},
      set lineJoin(_: unknown) {},
      set textAlign(_: unknown) {},
      set textBaseline(_: unknown) {},
      set shadowColor(_: unknown) {},
      set shadowBlur(_: unknown) {},
    };
    return ctx as unknown as CanvasRenderingContext2D;
  };

  it("drawSummary renders broadcast elements onto the canvas context", () => {
    const drawn: Drawn[] = [];
    const mockCtx = canvas(drawn);
    const mockQrImage = {} as HTMLImageElement;

    drawSummary(mockCtx, mockSummary, mockQrImage);
    const fillTextCalls = drawn.map((d) => d.text);

    // Verify key elements were drawn
    expect(fillTextCalls).toContain("T20 Championship Final");
    expect(fillTextCalls.some((t) => t.includes("Royal Tigers"))).toBe(true);
    expect(fillTextCalls.some((t) => t.includes("Coastal Kings"))).toBe(true);
    expect(fillTextCalls.some((t) => t.includes("178/5"))).toBe(true);
    expect(fillTextCalls.some((t) => t.includes("Virat Kohli"))).toBe(true);
    // Each innings names whose bowlers bowled in it.
    // The figures say which column is which.
    expect(fillTextCalls).not.toContain("Top batters");
    expect(fillTextCalls.join()).not.toContain("Bowling for");
    expect(fillTextCalls.some((t) => t.toLowerCase().includes("royal tigers won by 18 runs"))).toBe(true);
    expect(mockCtx.drawImage).toHaveBeenCalledWith(mockQrImage, expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number));
  });

  it.each([["wide", drawSummary], ["tall", drawSummaryPortrait]] as const)(
    "dims the side that lost, also where both have one name: %s",
    (_, draw) => {
      const drawn: Drawn[] = [];
      const name = "Harbour Town";
      const { team1, team2 } = mockSummary;
      draw(canvas(drawn), { ...mockSummary, result: `${name} won by 18 runs`, team1: { ...team1, name }, team2: { ...team2, name } }, null);
      const colorOf = (text: string) => drawn.find((d) => d.text === text)!.color;
      expect([colorOf("178/5"), colorOf("160/9")]).toEqual([COLORS.text, COLORS.dim]);
    },
  );

  it("tells long names whole on the tall one, in smaller letters", () => {
    const drawn: Drawn[] = [];
    const name = "Harbour Town and District Cricket Club Second Eleven";
    drawSummaryPortrait(canvas(drawn), { ...mockSummary, result: `${name} won by 5 wickets`, team1: { ...mockSummary.team1, name } }, null);
    const texts = drawn.map((d) => d.text);
    expect(texts).toContain(`${name} won by 5 wickets`);
    // In the card of its innings.
    expect(texts).toContain(name);
  });

  it("keeps both scores of a side that bats twice out of the other's, and out of its own name", () => {
    const drawn: Drawn[] = [];
    const name = "Harbour Town and District Cricket Club";
    const team1 = { ...mockSummary.team1, name, scoreLine: "450/7d & 180/10 (52.3)" };
    drawSummaryPortrait(canvas(drawn), { ...mockSummary, team1 }, null);
    const [mine, theirs] = ["450/7d & 180/10", "160/9"].map((t) => drawn.find((d) => d.text === t)!);
    expect(mine!.x + mine!.width / 2).toBeLessThan(theirs!.x - theirs!.width / 2);
    expect(mine!.x - mine!.width / 2).toBeGreaterThan(28);
    // In the card of its innings the one begins at the left, the other ends at the right.
    const score = drawn.find((d) => d.text === team1.scoreLine)!;
    const own = drawn.find((d) => d.y === score.y + 1)!;
    expect(own.text).toBe(name);
    expect(own.x + own.width).toBeLessThan(score.x - score.width);
  });

  const NOTE =
    "Match abandoned: Rain / Inclement Weather. Halted at 7.2 overs, no play possible before sunset";
  const ON = "Harbour Town Cricket Club Second Eleven go through";

  // An abandoned match has no player of the match, a tied one has no note.
  it.each([
    ["portrait, after a note", drawSummaryPortrait, NOTE, null, 364],
    ["portrait, above a player", drawSummaryPortrait, "Match tied", "Asha Rao", 364],
    ["landscape, after a note", drawSummary, NOTE, null, 322],
    ["landscape, above a player", drawSummary, "Match tied", "Asha Rao", 322],
  ] as const)(
    "says who goes through whole, on lines of its own: %s",
    (_, draw, result, playerOfTheMatch, bottom) => {
      const drawn: Drawn[] = [];
      const summary = { ...mockSummary, result, playerOfTheMatch, on: ON };
      draw(canvas(drawn), summary, null);
      // From the result down to the edge of its card.
      const from = drawn.findIndex((d) => d.text.startsWith(result.slice(0, 10)));
      const lines = drawn.slice(from).filter((d) => d.y < bottom);
      expect(lines.map((d) => d.text).join(" ")).toContain(ON);
      expect(lines.some((d) => d.text.startsWith("Harbour Town"))).toBe(true);
      // None over another, and the last one above the edge.
      const ys = [...lines.map((d) => d.y), bottom];
      expect(Math.min(...ys.slice(1).map((y, i) => y - ys[i]!))).toBeGreaterThanOrEqual(19);
    },
  );
});
