/**
 * The colours of Electric: what the enamel of a side is made of, the night
 * glass, and the light. Everything that is lighter, darker or on top of a
 * colour is worked out in OKLCH, so that a yellow stays yellow in the shade
 * and none goes to mud. A component names a tone (`paint(1)("main")`), and
 * the look's root holds it as a CSS variable.
 */

import type { OwnColours } from "../../overlay-themes";
import type { SideNo } from "../parts";
import { contrast, hexOf, lchOf, mix, sideColours, tone, type Lch, type SideColours } from "../shared/colour";
import type { PaletteContext } from "../types";

/** For what is live, and for nothing else. */
const VOLT = "#2ce6ff";
const INK = "#0b0824";
const WHITE = "#ffffff";
/** The dark line around the big words. */
export const INK_LINE = "#0a0530";

/** The sides that chose no colours. */
const OWN: [SideColours, SideColours] = [
  { main: "#1d4ed8", trim: "#f5b82e" },
  { main: "#c8102e", trim: "#ffffff" },
];

/** Out. */
const OUT: SideColours = { main: "#d9142a", trim: "#ffffff" };

/** Light does not bleach a colour: red goes to flame, blue to azure, green to leaf. */
const toLight = ({ c, h }: Lch) => (c < 0.04 ? 0 : h < 75 ? 7 : h > 125 && h < 180 ? -10 : h > 225 && h < 292 ? -13 : 0);
/** And its shade is a deeper colour, not a dirtier one: yellow falls to amber, orange to vermilion, green to pine. */
const toShade = ({ c, h }: Lch) => (c < 0.04 ? 0 : h > 80 && h < 118 ? -24 : h > 40 && h <= 80 ? -10 : h <= 40 ? -5 : h < 180 ? 9 : h > 225 && h < 280 ? 8 : 0);

/** The colour in small steps lighter or darker until it will do. (Black must not stand still: its lightness is counted, not read back.) */
function until(hex: string, step: number, does: (hex: string) => boolean): string {
  const k = lchOf(hex);
  let out = hex;
  for (let l = k.l; !does(out) && l > 0 && l < 1; ) {
    l += step;
    out = hexOf({ ...k, l });
  }
  return out;
}

/** The letters on a colour, and the colour itself where a few points are missing: it gives way, not they. */
function lettered(hex: string): { on: string; main: string } {
  const on = contrast(WHITE, hex) >= 3.6 ? WHITE : INK;
  return { on, main: until(hex, on === INK ? 0.01 : -0.01, (c) => contrast(on, c) >= (on === INK ? 5.6 : 5.42)) };
}

/** A colour lit from above, as far up and down as the letters on it allow. */
function lit(hex: string) {
  const { on, main } = lettered(hex);
  const k = lchOf(main);
  const [dark, pale] = [k.l < 0.3, k.l > 0.9];
  let up = dark ? 0.2 : pale ? 0.04 : 0.1;
  let down = dark ? 0.04 : pale ? 0.14 : 0.17;
  if (on === WHITE) while (up > 0 && contrast(on, tone(main, up, 1.06, toLight(k) / 2)) < 5.15) up -= 0.005;
  else while (down > 0 && contrast(on, tone(main, -down, 1.05, toShade(k))) < 4.9) down -= 0.01;
  return {
    on,
    main,
    pale,
    hot: tone(main, up + 0.13, 1.08, toLight(k)),
    top: tone(main, up, 1.06, toLight(k) / 2),
    foot: tone(main, -down, 1.05, toShade(k)),
    deep: tone(main, -down - 0.1, 1, toShade(k) * 1.15),
  };
}

/** A rim of metal: light, colour, dark, light, dark, as a bevel catches the lamps. */
function metal(hex: string) {
  const k = lchOf(hex);
  const base = k.l > 0.93 && k.c < 0.03 ? "#dfe4f2" : k.l < 0.35 ? "#8d93a8" : hex;
  return { m0: tone(base, 0.16, 0.45), m1: tone(base, 0.02), m2: tone(base, -0.2, 0.95), m3: tone(base, 0.12, 0.6), m4: tone(base, -0.3, 0.9) };
}

/** All a side is painted with. `glass`: what its lines and words are drawn on in a chart. */
function enamel({ main: chosen, trim }: SideColours, own: OwnColours | null, glass: readonly string[]) {
  const e = lit(chosen);
  const { on, main, hot, foot, deep, pale } = e;
  const dark = on === INK;
  // Where the second colour would drown in the first the letters' colour takes its place.
  const edge = contrast(trim, main) >= 1.7 ? trim : on;
  // On the night a side's colour must not disappear.
  const glow = until(main, 0.03, (c) => contrast(c, "#0d0b33") >= 3);
  // White cannot tint a photo: a white side does it with its second colour.
  const tint = pale && lchOf(trim).l < 0.85 ? trim : main;
  const t = lchOf(tint);
  const film = tint === main ? { hot, foot, deep } : { hot: tone(tint, 0.14, 1.05, toLight(t)), foot: tone(tint, -0.14, 1.03, toShade(t)), deep: tone(tint, -0.24, 1, toShade(t)) };
  const line = contrast(trim, "#0b1150") > 2 ? trim : dark ? main : WHITE;
  const body = contrast(line, WHITE) < 1.4 ? (pale ? tint : glow) : line;
  const ball = dark ? INK : edge;
  const dim = t.l < 0.3;
  const figure = dim ? "#04060a" : tone(tint, contrast(WHITE, tint) < 4.5 ? -0.48 : -0.3, 1, toShade(t) * 1.3);
  return {
    on,
    main,
    hot,
    top: e.top,
    foot,
    deep,
    edge,
    glow,
    /** What it lights the rail with: a black second colour gives none. */
    lamp: contrast(edge, "#070424") < 2.4 ? glow : edge,
    rim: tone(glow, 0.18, 0.7),
    /** Its line in a chart, and its name beside it. */
    mark: until(main, contrast(WHITE, glass[1]!) > 4.5 ? 0.02 : -0.02, (c) => glass.every((g) => contrast(c, g) >= 5.2)),
    line,
    /** The big words' body: its front, its middle and its last edge. */
    "body-a": tone(body, 0.04),
    "body-b": tone(body, -0.12),
    "body-c": tone(body, -0.3),
    "film-main": tint,
    "film-hot": film.hot,
    "film-foot": film.foot,
    "film-deep": film.deep,
    ...tileOf(own, pale),
    ...metal(trim),
    "slat-a": sheen(main)[0],
    "slat-b": sheen(main)[1],
    "slat-c": sheen(main)[2],
    "edge-a": sheen(edge)[0],
    "edge-b": sheen(edge)[1],
    "edge-c": sheen(edge)[2],
    gloss: dark ? "0.6" : "0.34",
    break: dark ? "0.16" : "0.34",
    fine: dark ? "#000000" : WHITE,
    bat: dark ? "#000000" : WHITE,
    batline: dark ? WHITE : "#000000",
    under: dark ? tone(main, 0.06) : deep,
    ball,
    "ball-hot": tone(ball, 0.14),
    "ball-foot": tone(ball, -0.2),
    seam: contrast(ball, WHITE) > 2.2 ? WHITE : deep,
    "lamp-hot": dim ? "#8b93a8" : tone(film.hot, 0.14, 0.8),
    figure,
    "figure-hot": tone(figure, 0.1),
    "figure-foot": tone(figure, -0.08),
  };
}

/** A slat from top to foot. A black one is lacquer: it takes the light as a grey sheen that runs out, and never as a white tick on the grass. */
const sheen = (hex: string): [string, string, string] => (lchOf(hex).l < 0.36 ? [tone(hex, 0.42), tone(hex, 0.12), hex] : [tone(hex, 0.12), hex, tone(hex, -0.13)]);

export type Tone = keyof ReturnType<typeof enamel>;

/** Whose enamel: a side's, the look's own (null), or red: a wicket is of the same colour for every side. */
export type Paint = SideNo | "out" | null;
/** One of its tones as a CSS colour. */
export const paint = (side: Paint | undefined) => (name: Tone) => `var(--e${side === "out" ? 3 : (side ?? 0)}-${name})`;

/** The tile of who is live: electric where it begins, periwinkle at its end, and never white. That is the score's. */
type Tile = Record<"tile-a" | "tile-b" | "tile-ink" | "tile-quiet" | "tile-edge", string>;

/** The dark behind everything that fills the picture: violet, and deep blue where a side is violet or blue itself. */
const DARK = {
  violet: { n0: "#050726", n1: "#110a45", n2: "#2a0c63", beam: "#8a6dff" },
  blue: { n0: "#030a1f", n1: "#071a42", n2: "#0b2c62", beam: "#5f9dff" },
};
const VIOLET = 290;
const nearViolet = ({ main }: SideColours) => {
  const { c, h } = lchOf(main);
  return c > 0.05 && Math.abs(h - VIOLET) < 40;
};

/** The night glass, its letters, and the light: in the look's own colours, or in the producer's two. */
function night(own: OwnColours | null, sides: readonly SideColours[]) {
  if (!own) {
    return {
      // Ink with a breath of violet: a side's own violet must not drown in it.
      g0: "#101a45",
      g1: "#121848",
      g2: "#1e1a58",
      sheen: "#8f97ff",
      shine: "0.2",
      shade: "#02000f",
      dim: "0.44",
      ink: WHITE,
      soft: "#c6cbf2",
      hair: "#cfd3ff",
      volt: VOLT,
      "volt-ink": VOLT,
      next: VOLT,
      vio: "#6d5cff",
      slash: "#8d86ff",
      rail: "#070424",
      ...DARK[sides.some(nearViolet) ? "blue" : "violet"],
    };
  }
  const { on, main, top, foot, deep } = lit(own.primary);
  const k = lchOf(main);
  const dark = on === WHITE;
  // White has no colour to give the night: then the accent does.
  const hue = k.c < 0.03 ? lchOf(own.accent) : k;
  const deepen = (l: number, c: number) => hexOf({ l, c: Math.min(hue.c, c), h: hue.h });
  return {
    g0: dark ? foot : main,
    g1: main,
    g2: dark ? top : foot,
    sheen: WHITE,
    shine: dark ? "0.16" : "0.4",
    shade: dark ? "#02000f" : deep,
    dim: dark ? "0.3" : "0.16",
    ink: on,
    soft: until(mix(on, main, 0.34), dark ? 0.02 : -0.02, (c) => Math.min(contrast(c, dark ? top : foot), contrast(c, main)) >= 5.2),
    hair: dark ? mix(WHITE, main, 0.25) : WHITE,
    volt: own.accent,
    "volt-ink": until(own.accent, dark ? 0.02 : -0.02, (c) => Math.min(contrast(c, dark ? top : foot), contrast(c, main)) >= 5),
    /** The ring of the next ball, in its dark slot. */
    next: until(own.accent, 0.02, (c) => contrast(c, "#0b0824") >= 4),
    vio: mix(main, own.accent, 0.4),
    slash: mix(dark ? WHITE : deep, main, 0.5),
    rail: deepen(0.13, 0.05),
    n0: deepen(0.14, 0.05),
    n1: deepen(0.2, 0.09),
    n2: deepen(0.27, 0.12),
    beam: mix(WHITE, own.accent, 0.5),
  };
}

/**
 * What lies under who is live. Beside white enamel light says nothing: there
 * it is dark, with an edge of light. In the producer's colours it is lit in
 * the accent on dark ground, and lacquered in it on pale ground.
 */
function tileOf(own: OwnColours | null, pale: boolean): Tile {
  if (!own && pale) return { "tile-a": "#0b1230", "tile-b": "#161c4e", "tile-ink": "#e4faff", "tile-quiet": "#b4c8ee", "tile-edge": VOLT };
  if (!own) return { "tile-a": "#19c7ea", "tile-b": "#6f74e6", "tile-ink": "#0b0a2e", "tile-quiet": "#0b0a2e", "tile-edge": "transparent" };
  if (lettered(own.primary).on === INK) {
    const { on, top, foot } = lit(own.accent);
    return { "tile-a": top, "tile-b": foot, "tile-ink": on, "tile-quiet": on, "tile-edge": "transparent" };
  }
  const bright = until(own.accent, 0.02, (c) => contrast(INK, c) >= 6);
  const deeper = tone(bright, -0.12, 1.05, toShade(lchOf(bright)));
  return { "tile-a": bright, "tile-b": until(deeper, 0.02, (c) => contrast(INK, c) >= 4.8), "tile-ink": INK, "tile-quiet": INK, "tile-edge": "transparent" };
}

export type Light = keyof ReturnType<typeof night> | keyof Tile;

/** A tone of the glass or of the light. */
export const el = (name: Light) => `var(--el-${name})`;

/** The look's own enamel, for what is about neither side. */
const ownEnamel = (own: OwnColours | null): SideColours => (own ? { main: own.primary, trim: own.accent } : { main: "#3c3bd0", trim: VOLT });

const named = (prefix: string, tones: Record<string, unknown>) => Object.fromEntries(Object.entries(tones).map(([k, v]) => [`--${prefix}-${k}`, String(v)]));

/** Every colour of the look for this match and scene. Worked out again only when one of them changes. */
let last: { key: string; vars: Record<string, string> } | null = null;
export function electricVars({ state, colours }: PaletteContext): Record<string, string> {
  const sides = sideColours(state, OWN);
  const key = JSON.stringify([sides, colours]);
  if (last?.key !== key) {
    const light = night(colours, sides);
    const paints = [ownEnamel(colours), ...sides, OUT].map((pair, i) => named(`e${i}`, enamel(pair, colours, [light.g0, light.g1, light.g2])));
    last = { key, vars: Object.assign(named("el", { ...light, ...tileOf(colours, false) }), ...paints) as Record<string, string> };
  }
  return last.vars;
}
