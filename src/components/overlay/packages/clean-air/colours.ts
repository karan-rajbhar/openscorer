/**
 * Clean Air's colours, all of them settled here once: the materials, where
 * the producer's own two colours take the place of ink and gold, and what the
 * look makes of a side's: its silk, the letters on it, its seams, its strip.
 */

import { STANDARD_PALETTE, type OverlayPalette } from "../../overlay-themes";
import { useStageStyle } from "../palette-context";
import type { SideNo } from "../parts";
import { alike, contrast, hexOf, lchOf, mix, sideColours, tone, type SideColours } from "../shared";
import type { PaletteContext } from "../types";
import { shade, type Material } from "./paint";

const WHITE = "#ffffff";
/** Letters on porcelain, and on a light silk. */
const INK = "#0b1233";
const DEEP = "#05081c";

/** For sides that chose no colours. */
const OWN: readonly [SideColours, SideColours] = [
  { main: "#1d4ed8", trim: "#f5b82e" },
  { main: "#c8102e", trim: "#ffffff" },
];

type Three = readonly [string, string, string];

/** A ground that letters stand on. */
interface Ground {
  face: Three;
  foot: string;
  /** Letters, and quieter ones. */
  on: string;
  soft: string;
}

const NIGHT: Ground = { face: ["#1c2a5e", "#0c1439", "#060a21"], foot: "#02040f", on: WHITE, soft: "#b4c0e2" };
/** What stands out beside a yellow side, and beside a yellow and a blue one. */
const SKY: Ground = { face: ["#b8f3ff", "#5fdcf7", "#25b9e0"], foot: "#0a6d8c", on: INK, soft: INK };
const SNOW: Ground = { face: [WHITE, "#eef2fa", "#cfd8e8"], foot: "#5d6a86", on: INK, soft: INK };
const GOLD: Ground = { face: ["#ffe9a0", "#ffd24a", "#f7b21c"], foot: "#b0740a", on: INK, soft: INK };
/** What these say they say in every match: the producer's colours leave them alone. */
const MEANT = {
  four: { face: ["#2b8af4", "#0f5fd0", "#0a4298"], foot: "#052456", on: WHITE, soft: "#dcebff" },
  six: { face: ["#8e50f7", "#6525d8", "#45149e"], foot: "#260860", on: WHITE, soft: "#eadfff" },
  wicket: { face: ["#ec3347", "#cf1529", "#9d0a1d"], foot: "#56040f", on: WHITE, soft: "#ffe0e3" },
} satisfies Record<string, Ground>;

const least = (face: readonly string[], on: string) => Math.min(...face.map((f) => contrast(f, on)));

/** Whether one would be lost beside the other: the same colour, or its neighbour (yellow and orange). */
function near(a: string, b: string): boolean {
  const [x, y] = [lchOf(a), lchOf(b)];
  const apart = Math.abs(((x.h - y.h + 540) % 360) - 180);
  return alike(a, b) || (x.c > 0.09 && y.c > 0.09 && apart < 50 && x.l > 0.6 && y.l > 0.6);
}

/** The producer's colour as a ground: a little lighter or darker until letters hold on all of it. */
function groundOf(hex: string): Ground {
  const on = contrast(hex, WHITE) >= 4 ? WHITE : DEEP;
  const away = on === WHITE ? -0.015 : 0.015;
  const at = (d: number): Three => [tone(hex, d + 0.055), tone(hex, d), tone(hex, d - 0.065)];
  let face = at(0);
  for (let i = 1; least(face, on) < 5.2 && i < 30; i++) face = at(away * i);
  return { face, foot: tone(face[2], on === WHITE ? -0.12 : -0.28), on, soft: softer(on, face) };
}

/** What the look makes of a side. */
interface SideInk {
  /** Its silk, as light or as dark as letters on it need. */
  silk: string;
  trim: string;
  /** Where a nearly white or black side shows its colour: rims, a glow, who is on strike. */
  live: string;
  on: string;
}

function inkOf({ main, trim }: SideColours): SideInk {
  const own = lchOf(main);
  const live = own.c > 0.06 || lchOf(trim).c <= 0.06 ? main : trim;
  // White where a side would wear white on it, else ink; then small steps until they hold.
  const on = contrast(main, WHITE) >= 3.2 ? WHITE : DEEP;
  // Black cloth is seen by the light on it: as dark as the plate it would be gone.
  const lit = on === WHITE && own.l < 0.34 ? hexOf({ l: 0.3 + own.l * 0.24, c: Math.max(own.c, 0.025), h: own.c < 0.02 ? 262 : own.h }) : main;
  let silk = lit;
  for (let i = 1; contrast(silk, on) < (on === WHITE ? 5.4 : 6.6) && i < 14; i++) silk = shade(lit, (on === WHITE ? -0.01 : 0.01) * i);
  return { silk, trim, live, on };
}

/** The solid colour of a side's strip on pearl, where a nearly white one would not be seen: then it is the colour that side is set off with, else the ink. */
function stripOf(side: SideColours, ink: Ground): Pick<SideInk, "silk" | "on"> {
  const seen = (s: SideInk) => lchOf(s.silk).l < 0.88;
  return [inkOf(side), inkOf({ main: side.trim, trim: side.main })].find(seen) ?? { silk: ink.face[1], on: ink.on };
}

/** Both sides as lines on pearl: dark enough for letters too, and none to be taken for the other. */
function linesOf(sides: readonly [SideColours, SideColours], strips: readonly Pick<SideInk, "silk">[]): [string, string] {
  const inked = (hex: string) => {
    let line = hex;
    for (let i = 1; contrast(line, "#e6ebf5") < 4.6 && i < 40; i++) line = shade(hex, -0.015 * i);
    return line;
  };
  const first = inked(strips[0]!.silk);
  const wishes = [strips[1]!.silk, sides[1].main, sides[1].trim, OWN[1].main, OWN[0].main].map(inked);
  return [first, wishes.find((c) => !alike(c, first)) ?? wishes[0]!];
}

/** Quieter letters on `ground`, as quiet as they may be. */
function softer(on: string, face: readonly string[], most = 0.3): string {
  for (let part = most; part > 0.05; part -= 0.04) {
    const soft = mix(on, face[0]!, part);
    if (least(face, soft) >= 4.8) return soft;
  }
  return on;
}

const grounds = (name: string, { face, foot, on, soft }: Ground) => ({
  [`--air-${name}-1`]: face[0],
  [`--air-${name}-2`]: face[1],
  [`--air-${name}-3`]: face[2],
  [`--air-${name}-foot`]: foot,
  [`--air-${name}-on`]: on,
  [`--air-${name}-soft`]: soft,
});

const sideVars = (no: number, { silk, trim, live, on }: SideInk, strip: Pick<SideInk, "silk" | "on">) => ({
  [`--air-side${no}-silk`]: silk,
  [`--air-side${no}-trim`]: trim,
  [`--air-side${no}-live`]: live,
  [`--air-side${no}-on`]: on,
  [`--air-side${no}-strip`]: strip.silk,
  [`--air-side${no}-strip-on`]: strip.on,
  // A strip is lit from above: its lightest part is where quiet letters are lost first.
  [`--air-side${no}-strip-soft`]: softer(strip.on, [shade(strip.silk, 0.1), strip.silk], 0.24),
});

export function vars({ state, colours }: PaletteContext): Record<string, string> {
  const ink = colours ? groundOf(colours.primary) : NIGHT;
  const gold = colours ? groundOf(colours.accent) : GOLD;
  const chosen = sideColours(state, OWN);
  const sides = chosen.map(inkOf) as [SideInk, SideInk];
  const strips = [stripOf(chosen[0], ink), stripOf(chosen[1], ink)] as const;
  const lines = linesOf(chosen, strips);
  // Beside a side in yellow or orange gold no longer says "now": another light does.
  const call = [gold, ...(colours ? [] : [SKY]), SNOW].find((g) => ![...sides.map((s) => s.silk), ink.face[1]].some((c) => near(c, g.face[1]))) ?? gold;
  // A ball is dark on pearl, whatever the panels are.
  const chip = lchOf(ink.face[1]).l < 0.5 ? ink.face : NIGHT.face;
  const deep = lchOf(ink.face[1]);
  const text = colours ? hexOf({ l: 0.2, c: Math.min(deep.c, 0.06), h: deep.h }) : INK;
  const letters = (l: number, c: number, own: string) => (colours ? hexOf({ l, c: Math.min(deep.c, c), h: deep.h }) : own);
  return {
    ...grounds("ink", ink),
    ...grounds("gold", gold),
    ...grounds("call", call),
    ...grounds("four", MEANT.four),
    ...grounds("six", MEANT.six),
    ...grounds("wicket", MEANT.wicket),
    "--air-lamp": tone(ink.face[1], 0.24),
    // What a large figure throws on the ink: dark letters on a white plate throw nothing.
    "--air-ink-throw": ink.on === WHITE ? "0 3px 5px rgba(2, 4, 15, 0.7)" : "none",
    "--air-chip-1": chip[0],
    "--air-chip-2": chip[2],
    "--air-text": text,
    "--air-text-2": letters(0.36, 0.06, "#323d62"),
    "--air-text-3": letters(0.45, 0.05, "#4a5474"),
    ...sideVars(0, { silk: ink.face[0], trim: gold.face[1], live: ink.face[0], on: ink.on }, { silk: ink.face[1], on: ink.on }),
    ...sideVars(1, sides[0], strips[0]),
    ...sideVars(2, sides[1], strips[1]),
    "--air-side1-line": lines[0],
    "--air-side2-line": lines[1],
  };
}

/** For what is drawn the same in every look: the holding card. */
export function palette(ctx: PaletteContext): OverlayPalette {
  const v = vars(ctx) as Record<`--air-${string}`, string>;
  return {
    ...STANDARD_PALETTE,
    bar: v["--air-ink-2"]!,
    barText: v["--air-ink-on"]!,
    barMuted: v["--air-ink-soft"]!,
    panel: v["--air-ink-3"]!,
    panelText: v["--air-ink-on"]!,
    panelMuted: v["--air-ink-soft"]!,
    accent: v["--air-gold-2"]!,
    accentText: v["--air-gold-on"]!,
    team1: v["--air-side1-silk"]!,
    team1Text: v["--air-side1-on"]!,
    team2: v["--air-side2-silk"]!,
    team2Text: v["--air-side2-on"]!,
  };
}

// ---- what is painted reads them here ----------------------------------------------

export type MaterialName = "pearl" | "ink" | "gold" | "call" | keyof typeof MEANT;

/** What is painted of a side; `strip`: its solid colour on pearl. */
export type Dye = SideInk & { strip: string };

export interface Air {
  material: (name: MaterialName) => Material;
  side: (no: SideNo | null) => Dye;
  lamp: string;
  text: string;
}

const PEARL: Material = { face: [WHITE, "#eef2fa", "#cdd6e6"], foot: "#2c3758", rim: [1, 0.9, 0.55, 0.35] };

/** The colours as the look that is on air has them. */
export function useAir(): Air {
  const style = (useStageStyle() ?? vars({ state: null, colours: null })) as Record<string, string>;
  const get = (name: string) => style[`--air-${name}`]!;
  return {
    material: (name) => {
      if (name === "pearl") return PEARL;
      const dark = get(`${name}-on`) === WHITE;
      return { face: [get(`${name}-1`), get(`${name}-2`), get(`${name}-3`)], foot: get(`${name}-foot`), rim: dark ? [0.85, 0.28, 0.12, 0.3] : [0.75, 0.75, 0.75, 0.75] };
    },
    side: (no) => ({ silk: get(`side${no ?? 0}-silk`), trim: get(`side${no ?? 0}-trim`), live: get(`side${no ?? 0}-live`), on: get(`side${no ?? 0}-on`), strip: get(`side${no ?? 0}-strip`) }),
    lamp: get("lamp"),
    text: get("text"),
  };
}
