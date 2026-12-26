import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  DEFAULT_OVERLAY_THEME,
  FORMER_THEMES,
  OVERLAY_THEMES,
  readableTextOn,
  resolveAuctionTheme,
  resolveOverlayTheme,
  STANDARD_PALETTE,
} from "./overlay-themes";

const AA = 4.5;

describe("the looks", () => {
  it("each have a label and a description, the one a stream starts with among them", () => {
    const ids = OVERLAY_THEMES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(DEFAULT_OVERLAY_THEME);
    for (const t of OVERLAY_THEMES) {
      expect(t.label).toMatch(/^[A-Z][a-z]/);
      expect(t.description.length).toBeGreaterThan(10);
    }
  });

  // Every id there ever was: in links in OBS and in stored streams.
  it.each([
    ["franchise-night", ["franchise-night", "standard", "team", "custom", "test-classic", "starsports", "sonysports", "foxcricket", "skysports", "apex", "agni", "dharma", "thunder", "nakshatra", "broadcast", "dark", "emerald"]],
    ["world-event", ["world-event", "light", "minimal"]],
    ["summer-bash", ["summer-bash", "hundred-ball", "thehundred", "volt"]],
  ])("%s stands in for those that are gone", (look, ids) => {
    for (const id of ids) expect(resolveOverlayTheme(id), id).toBe(look);
  });

  it("lead from a former one to one there is", () => {
    const ids = OVERLAY_THEMES.map((t) => t.id);
    for (const [former, look] of FORMER_THEMES) {
      expect(ids, former).toContain(look);
      expect(ids, former).not.toContain(former);
    }
  });

  it("are found however the id is written, and never none", () => {
    expect(resolveOverlayTheme(" World-Event ")).toBe("world-event");
    expect(resolveOverlayTheme("Light")).toBe("world-event");
    // The last two are words every object knows.
    for (const none of [null, undefined, "", "neon", "constructor", "__proto__"]) {
      expect(resolveOverlayTheme(none), String(none)).toBe(DEFAULT_OVERLAY_THEME);
    }
  });

  it("are an auction's only where its link names one of today's", () => {
    expect(resolveAuctionTheme("Summer-Bash")).toBe("summer-bash");
    for (const other of [null, "", "standard", "light", "constructor"]) {
      expect(resolveAuctionTheme(other), String(other)).toBe("standard");
    }
  });
});

describe("colours", () => {
  it("keep every text of an auction's own look at AA contrast", () => {
    const p = STANDARD_PALETTE;
    for (const [what, fg, bg] of [
      ["bar", p.barText, p.bar],
      ["panel", p.panelText, p.panel],
      ["card", p.cardText, p.card],
      ["card muted", p.cardMuted, p.card],
      ["accent", p.accentText, p.accent],
      ["team 1", p.team1Text, p.team1],
      ["team 2", p.team2Text, p.team2],
    ] as const) {
      expect(contrastRatio(fg, bg), what).toBeGreaterThanOrEqual(AA);
    }
  });

  it("have a text that can be read on them, whatever is picked", () => {
    for (const c of [
      "#ffffff", "#000000", "#777777", "#808080", "#ffcc00", "#00ff00",
      "#ff0000", "#0000ff", "#1e3a8a", "#f59e0b", "#ec4899", "#14b8a6",
      "#a3e635", "#7c3aed", "#94a3b8",
    ]) {
      expect(contrastRatio(readableTextOn(c), c), c).toBeGreaterThanOrEqual(AA);
    }
  });
});
