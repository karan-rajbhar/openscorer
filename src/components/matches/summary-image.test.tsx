import { describe, it, expect, vi } from "vitest";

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
    },
  };

  /** A canvas on which every letter is 8 wide; `drawn` gets each text and its place. */
  const canvas = (drawn: { text: string; y: number }[]) =>
    ({
      createLinearGradient: vi.fn(() => ({
        addColorStop: vi.fn(),
      })),
      createRadialGradient: vi.fn(() => ({
        addColorStop: vi.fn(),
      })),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn((text: string, _x: number, y: number) => {
        drawn.push({ text: String(text), y });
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
      measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
      set fillStyle(_: unknown) {},
      set strokeStyle(_: unknown) {},
      set lineWidth(_: unknown) {},
      set lineCap(_: unknown) {},
      set lineJoin(_: unknown) {},
      set font(_: unknown) {},
      set textAlign(_: unknown) {},
      set textBaseline(_: unknown) {},
      set shadowColor(_: unknown) {},
      set shadowBlur(_: unknown) {},
    }) as unknown as CanvasRenderingContext2D;

  it("drawSummary renders broadcast elements onto the canvas context", () => {
    const drawn: { text: string; y: number }[] = [];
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
      const drawn: { text: string; y: number }[] = [];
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
