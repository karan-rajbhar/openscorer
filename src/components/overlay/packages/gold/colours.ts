/**
 * Gold's colours: midnight glass, polished gold with cool steel beside it, and
 * the sides' enamel, under one light from above. A side's colour is never
 * faded into the glass, where a yellow turns to mud: it is a field with a hard
 * edge along the cut, and beside it the glass is only glass.
 *
 * A producer's own two take the place of the first two: the one becomes the
 * glass, the other the gold. All is settled here, once, as CSS variables on
 * the stage's root: `--g-…` the look's own, `--s1-…` and `--s2-…` the two
 * sides, `--s0-…` a side that is not of this match.
 */

import { luminance, type OverlayPalette } from "../../overlay-themes";
import type { SideNo } from "../parts";
import { contrast, hexOf, lchOf, sideColours, tone, type SideColours } from "../shared";
import type { PaletteContext } from "../types";

const NIGHT = "#0a1030";
const INK = "#070b22";
const WHITE = "#ffffff";
/** The metal, and what stands out in letters. */
const GOLD = { metal: "#e2ae4c", text: "#ffd772" };

/** What sides go by that chose no colours: far apart, and both at home beside the glass. */
const OWN: readonly [SideColours, SideColours] = [
  { main: "#1d4ed8", trim: "#f5b82e" },
  { main: "#c8102e", trim: "#ffffff" },
];

const clamp = (v: number, least = 0, most = 1) => Math.min(most, Math.max(least, v));

/** `hex` lighter (`by` over 0) or darker, until it stands out from `on` by `least`. */
function until(hex: string, by: number, on: string, least: number): string {
  let now = hex;
  for (let i = 0; i < 80 && contrast(now, on) < least; i++) now = tone(now, by);
  return now;
}

// ---- the glass ------------------------------------------------------------------

function glassOf(primary: string | undefined) {
  const pale = !!primary && contrast(WHITE, primary) < 4.5;
  // Letters stand on it and light falls on it: it keeps clear of the middle tones.
  const night = until(primary ?? NIGHT, pale ? 0.01 : -0.01, pale ? INK : WHITE, 7.5);
  const { c, h } = lchOf(night);
  const tint = (l: number, chroma: number) => hexOf({ l, c: chroma * Math.min(1.1, c / 0.064), h });
  const steel = (l: number) => hexOf({ l, c: 0.035, h: 268 });
  const both = { night, gap: tint(0.11, 0.026), "steel-0": steel(0.97), "steel-1": steel(0.8), "steel-2": steel(0.6), "steel-3": steel(0.36) };
  if (pale) {
    const ink = tint(0.162, 0.048);
    return {
      ...both,
      pale,
      text: ink,
      soft: until(tint(0.3, 0.05), -0.01, night, 6.5),
      mist: until(tint(0.4, 0.05), -0.01, tone(night, -0.12), 5),
      "well-0": tone(night, -0.12),
      "well-1": tone(night, -0.07),
      lane: tone(night, -0.07, 1.2),
      grid: tone(night, -0.18),
      lit: WHITE,
      sky: WHITE,
      shade: tone(night, -0.3),
      "lamp-0": WHITE,
      "lamp-1": WHITE,
      "score-1": tint(0.27, 0.05),
      "ball-0": tint(0.42, 0.05),
      "ball-1": tint(0.3, 0.05),
    };
  }
  // Where the light falls on it.
  const lit = tone(night, 0.045, 1.2);
  return {
    ...both,
    pale,
    text: WHITE,
    soft: until(tint(0.92, 0.036), 0.01, lit, 6.5),
    mist: until(tint(0.84, 0.054), 0.01, lit, 5.6),
    "well-0": tone(night, -0.1, 0.4),
    "well-1": tone(night, -0.02, 0.9),
    lane: tone(night, 0.085, 1.5),
    grid: tone(night, 0.17, 1.3),
    lit: tint(0.931, 0.033),
    sky: tint(0.805, 0.098),
    shade: tint(0.103, 0.033),
    "lamp-0": tint(0.865, 0.066),
    "lamp-1": tint(0.6, 0.17),
    "score-1": tint(0.915, 0.041),
    "ball-0": tone(night, 0.22, 1.8),
    "ball-1": tone(night, 0.09, 1.45),
  };
}
type Glass = ReturnType<typeof glassOf>;

// ---- the metal ------------------------------------------------------------------

/** From the glint to the shaded edge, `0` to `7`; what stands out in letters; the tones of a large figure. */
function metalOf(accent: string | undefined, glass: Glass) {
  const { l, c, h } = lchOf(accent ?? GOLD.metal);
  const mid = clamp(l, 0.45, 0.8);
  // Gold turns to lemon in the light and to amber in the shade.
  const warm = h > 40 && h < 110 ? 1 : 0;
  const up = (part: number, chroma: number, turn: number) => hexOf({ l: mid + (1 - mid) * part, c: c * chroma, h: h + turn * warm });
  const down = (part: number, chroma: number, turn: number) => hexOf({ l: mid * part, c: c * chroma, h: h - turn * warm });
  const metal = [up(0.96, 0.13, 19), up(0.8, 0.52, 13), up(0.64, 0.7, 11), up(0.32, 1.05, 5), hexOf({ l: mid, c, h }), down(0.885, 1, 6), down(0.7, 0.84, 11), down(0.54, 0.66, 15)] as const;
  const away = glass.pale ? -0.01 : 0.01;
  const gold = until(accent ?? GOLD.text, away, tone(glass.night, glass.pale ? -0.12 : 0.045), 5);
  const figure = (glass.pale ? [tone(gold, 0.05), gold, tone(gold, -0.05)] : [metal[0], metal[2], metal[4]]).map((f) => until(f, away, glass.night, 3.4));
  return {
    "metal-0": metal[0],
    "metal-1": metal[1],
    "metal-2": metal[2],
    "metal-3": metal[3],
    "metal-4": metal[4],
    "metal-5": metal[5],
    "metal-6": metal[6],
    "metal-7": metal[7],
    gold,
    "on-gold": contrast(INK, metal[4]) >= 4.5 ? INK : WHITE,
    "figure-0": figure[0]!,
    "figure-1": figure[1]!,
    "figure-2": figure[2]!,
  };
}

/** What means something keeps its colour, whatever the producer chose. */
const MEANING = { "wicket-0": "#f0364a", "wicket-1": "#a80f1c", "four-0": "#1f72e8", "four-1": "#0a48bb", "six-0": "#ffe9a6", "six-1": "#d29a38", ink: INK };

type OwnTone = Exclude<keyof Glass, "pale"> | keyof ReturnType<typeof metalOf> | keyof typeof MEANING;

/** One of the look's own colours as a CSS value. */
export const g = (tone: OwnTone): string => `var(--g-${tone})`;

// ---- the sides ------------------------------------------------------------------

/** A blue drifts to violet in the shade, a yellow to green: both are turned back. */
const turnOf = ({ c, h }: { c: number; h: number }) => (h > 240 && h < 291 ? -6 : h > 63 && h < 120 && c > 0.08 ? -14 : 0);

function deep(hex: string, k: number, keep = 0.86): string {
  const at = lchOf(hex);
  return hexOf({ l: at.l * k, c: at.c * keep, h: at.h + turnOf(at) * Math.min(1, (1 - k) * 2.2) });
}

/** The six tones of a rim in this colour. */
function rimOf(hex: string) {
  const at = lchOf(hex);
  const l = clamp(at.l, 0.5, 0.9);
  const step = (by: number, chroma = 1) => hexOf({ l: clamp(l + by, 0.12, 0.985), c: at.c * chroma, h: at.h });
  return { "rim-0": step(0.2, 0.4), "rim-1": step(0.03), "rim-2": step(-0.2), "rim-3": step(0.2, 0.35), "rim-4": step(-0.04), "rim-5": step(-0.32) };
}

/** Lit at the top and never more than a quarter darker at the foot; its letters read from top to foot. */
function enamelOf(main: string) {
  const at = lchOf(main);
  const { l, c, h } = at;
  const ink = contrast(WHITE, main) >= 4.2 ? WHITE : INK;
  let hi = l + 0.07;
  let lo = l * (ink === WHITE ? 0.75 : 0.84);
  if (ink === WHITE) while (hi > 0 && contrast(WHITE, hexOf({ l: hi, c, h })) < 4.6) hi -= 0.01;
  else while (lo < 1 && contrast(INK, hexOf({ l: lo, c, h })) < 4.6) lo += 0.01;
  const middle = Math.min(hi, l * 0.97);
  if (l < 0.3) [hi, lo] = [0.36, 0.16];
  // White is silver here: it would outshine the score.
  if (l > 0.8 && c < 0.06) return { ink, "enamel-0": hexOf({ l: 0.95, c, h }), "enamel-1": hexOf({ l: 0.87, c: 0.012, h: 264 }), "enamel-2": hexOf({ l: 0.74, c: 0.02, h: 264 }) };
  return { ink, "enamel-0": hexOf({ l: clamp(hi), c, h }), "enamel-1": l < 0.3 ? hexOf({ l: 0.25, c, h }) : hexOf({ l: middle, c, h: h + turnOf(at) * 0.3 }), "enamel-2": hexOf({ l: lo, c: c * 0.95, h: h + turnOf(at) }) };
}

function sideOf({ main, trim: second }: SideColours, glass: Glass) {
  const at = lchOf(main);
  const { l, c, h } = at;
  const dark = l < 0.3;
  // A side darker than the glass is set off from it by its second colour.
  const source = lchOf(dark && !glass.pale ? second : main);

  // The crest of a side without a logo: its field, and a band in its second colour with its letters.
  const near = contrast(main, second) < 1.5;
  const trim = near ? (luminance(main) > 0.4 ? "#101418" : "#f2f5fb") : second;
  let letters = contrast(main, trim) >= 4.5 ? main : contrast(WHITE, trim) >= 4.5 ? WHITE : INK;
  let top = 0.1;
  let low = 0.8;
  if (luminance(letters) > luminance(trim)) while (top > 0 && contrast(letters, tone(trim, top, 0.85)) < 4.6) top -= 0.01;
  else {
    while (low < 0.93 && contrast(letters, deep(trim, low, 1)) < 4.6) low += 0.01;
    for (let i = 0; i < 40 && contrast(letters, deep(trim, low, 1)) < 4.6; i++) letters = deep(letters, 0.97, 1);
  }

  return {
    ...enamelOf(main),
    /** Beside the enamel, in thin blades; and in letters and lines on the glass. */
    glow: hexOf({ ...source, l: glass.pale ? source.l : Math.max(source.l, 0.45) }),
    edge: until(hexOf({ l: glass.pale ? Math.min(source.l, 0.5) : clamp(source.l + 0.2, 0.7, 0.97), c: source.c * 0.75, h: source.h }), glass.pale ? -0.01 : 0.01, tone(glass.night, glass.pale ? -0.06 : 0.045), 4.6),
    /** A chart's lines and bars, and letters beside them: as full as they may be. */
    line: until(hexOf({ ...source, l: glass.pale ? Math.min(source.l, 0.55) : Math.max(source.l, 0.55) }), glass.pale ? -0.01 : 0.01, tone(glass.night, glass.pale ? -0.06 : 0.045), 4.6),
    "field-0": dark ? hexOf({ l: 0.36, c, h }) : tone(main, 0.1),
    "field-1": dark ? hexOf({ l: 0.24, c, h }) : main,
    "field-2": dark ? hexOf({ l: 0.12, c, h }) : deep(main, 0.46),
    ...rimOf(trim),
    "band-0": tone(trim, top, 0.85),
    "band-1": trim,
    "band-2": deep(trim, low, 1),
    letters,
    wicket: luminance(main) > 0.5 ? "#0b1130" : WHITE,
  };
}

type SideTone = keyof ReturnType<typeof sideOf>;

/** The colours of a side as CSS values; null: a side of another match. */
export const inkOf =
  (side: SideNo | null) =>
  (tone: SideTone): string =>
    `var(--s${side ?? 0}-${tone})`;

// ---- as the stage takes them ----------------------------------------------------

function settle({ state, colours }: PaletteContext) {
  const glass = glassOf(colours?.primary);
  const [one, two] = sideColours(state, OWN);
  const other = { main: tone(glass.night, glass.pale ? -0.55 : 0.16, 1.5), trim: colours?.accent ?? GOLD.metal };
  return { glass, metal: metalOf(colours?.accent, glass), sides: [other, one, two].map((side) => sideOf(side, glass)) };
}

export function goldVars(ctx: PaletteContext): Record<string, string> {
  const { glass, metal, sides } = settle(ctx);
  const vars: Record<string, string> = {};
  for (const [of, tones] of Object.entries({ g: { ...glass, ...metal, ...MEANING }, s0: sides[0]!, s1: sides[1]!, s2: sides[2]! })) {
    for (const [name, value] of Object.entries(tones)) if (typeof value === "string") vars[`--${of}-${name}`] = value;
  }
  return vars;
}

export function goldPalette(ctx: PaletteContext): OverlayPalette {
  const { glass, metal, sides } = settle(ctx);
  const [, one, two] = sides as [unknown, ReturnType<typeof sideOf>, ReturnType<typeof sideOf>];
  return {
    bar: glass.night,
    barText: glass.text,
    barMuted: glass.mist,
    panel: glass["well-1"],
    panelText: glass.text,
    panelMuted: glass.mist,
    card: glass.night,
    cardText: glass.text,
    cardMuted: glass.mist,
    cardLine: glass.lane,
    accent: metal.gold,
    accentText: contrast(INK, metal.gold) >= 4.5 ? INK : WHITE,
    line: glass.lane,
    shadow: "0 14px 30px rgba(0, 2, 14, 0.6)",
    team1: one["enamel-1"],
    team1Text: one.ink,
    team2: two["enamel-1"],
    team2Text: two.ink,
  };
}
