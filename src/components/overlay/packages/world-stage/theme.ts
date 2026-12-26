/**
 * The colours of World Stage. The look has three materials: pearl (white, the
 * light on it), lacquer (navy, in a steel rim) and vivid enamel (violet to
 * magenta) for what matters now; and the petals, a run of hues from coral to
 * cyan. A producer's two colours take the place of lacquer and enamel, and the
 * petals open from one into the other; the pearl, the steel and what means
 * something (a wicket, a four, a six) stay.
 *
 * They are set once as `--ws-*` on the stage. What is painted on a canvas
 * reads the same values through {@link useTheme}.
 */
import { useMemo } from "react";
import type { OverlayPalette } from "../../overlay-themes";
import { useStageStyle } from "../palette-context";
import { alike, contrast, hexOf, lchOf, mix, sideColours, type SideColours } from "../shared";
import type { PaletteContext } from "../types";

const OWN = {
  /** Letters on pearl: what counts, what is beside it, what is a label. */
  ink: "#0b1446",
  ink2: "#2a345f",
  ink3: "#465079",
  /** The relief in the pearl. */
  silk: "#a3b1d5",
  /** Lacquer from its upper edge to its foot, the light on it, letters on it, its relief. */
  lacquer1: "#2338a0",
  lacquer2: "#131f6b",
  lacquer3: "#070b30",
  glow: "#5b78ff",
  onLacquer: "#ffffff",
  onLacquerLow: "#c9d4ff",
  /** Under large letters on it: what sets them off. */
  under: "#02041c99",
  onLacquer2: "#c6d1fb",
  fold1: "#8fa4ff",
  fold2: "#02041c",
  /** Vivid enamel: at its ends and in its middle, letters on it, its relief. */
  vivid1: "#4d1fd0",
  vivid2: "#c40d83",
  onVivid: "#ffffff",
  fold3: "#ff9ad8",
  fold4: "#1c0a70",
  /** The petals, in the light and in the shade. The shade has another hue: coral falls into crimson, magenta into violet. */
  lit: "#ffd9a6 0%, #ffa468 14%, #ff6a58 34%, #f0349f 54%, #9145f8 80%, #5b6dfc 93%, #35c6f7 100%",
  shade: "#ff9560 0%, #f2603f 14%, #d8225a 34%, #9d118d 54%, #4a17c4 80%, #2a37cc 93%, #127ade 100%",
  /** The picture behind a full card, from its middle outwards. */
  night1: "#1b2c9a",
  night2: "#0b1356",
  night3: "#04071f",
  /** The light behind a SIX, and the side of its letters from the face down. */
  blaze1: "#e0269b",
  blaze2: "#6a26e0",
  side: "#ffb08a 0%, #ff5f6d 12%, #d3127f 40%, #5a1fd6 75%, #160f66 100%",
  /** The petals of a four. */
  four: "#e2f7ff 0%, #9fdcff 18%, #3fb0f8 46%, #2b69ee 78%, #5446e6 100%",
  fourShade: "#8ccdf6 0%, #3f9fe6 18%, #1167cd 46%, #0c33a4 78%, #21178f 100%",
};

/** What a wicket turns the enamel and the petals into, whoever chose the colours. */
export const WICKET = {
  vivid1: "#8f0a3c",
  vivid2: "#e0213f",
  onVivid: "#ffffff",
  fold3: "#ffb0a8",
  fold4: "#3a0424",
  lit: "#ff9a86 0%, #ff5566 20%, #ea1f63 50%, #a01a86 78%, #4a34d0 100%",
  shade: "#f0524f 0%, #c9133f 20%, #930c4e 50%, #4c0f6e 78%, #1a1478 100%",
};

/** For a match whose sides chose no colours. */
const SIDES: readonly [SideColours, SideColours] = [
  { main: "#c40d83", trim: "#ffd9a6" },
  { main: "#1f56d8", trim: "#e8f1ff" },
];

const WHITE = "#ffffff";
const BLACK = "#03040a";

/** A colour in the light (up to 1) or in the shade (down to -1) that stays itself: yellow falls towards amber, blue towards violet, nothing towards grey. */
export function inLight(hex: string, v: number): string {
  const { l, c, h } = lchOf(hex);
  if (v >= 0) return hexOf({ l: l + (1 - l) * v, c: c * (1 - v * 0.62), h });
  if (c < 0.03) return hexOf({ l: l * (1 + v * (l > 0.6 ? 0.42 : 0.6)), c: c - 0.018 * v, h: 270 });
  const turn = h > 40 && h < 125 ? 26 : h > 180 && h < 310 ? -10 : h <= 40 || h > 340 ? 8 : -6;
  return hexOf({ l: l * (1 + v * 0.56), c: c * (1 + v * 0.22), h: h + turn * v });
}

/** The same, only as far as letters of the other colour can be read on it. */
export function inLightFor(hex: string, v: number, letters: string): string {
  for (let part = v; Math.abs(part) > 0.01; part *= 0.84) {
    const at = inLight(hex, part);
    if (contrast(at, letters) >= 4.6) return at;
  }
  return hex;
}

/** Letters on a colour: the wanted ones if they can be read, else white or dark. */
export const lettersOn = (ground: string, wanted?: string, dark = OWN.ink): string => {
  if (wanted && contrast(wanted, ground) >= 4.5) return wanted;
  if (contrast(WHITE, ground) >= 4.5) return WHITE;
  return contrast(dark, ground) >= 4.5 ? dark : BLACK;
};

export type Theme = typeof OWN & { main1: string; trim1: string; main2: string; trim2: string };

/** Everything the look's own colours are, from a producer's two. */
function fromTwo(primary: string, accent: string): typeof OWN {
  const [p, a] = [lchOf(primary), lchOf(accent)];
  /** Whose hue the dark letters, the night and the relief have. */
  const hue = p.c > 0.03 ? p : a.c > 0.03 ? a : { c: 0.03, h: 270 };
  const dark = (l: number, most: number) => hexOf({ l, c: Math.min(hue.c, most), h: hue.h });
  const ink = dark(0.22, 0.07);
  const onLacquer = lettersOn(primary, undefined, ink);
  const onVivid = lettersOn(accent, undefined, ink);
  const pale = onLacquer !== WHITE;
  const panel = (v: number) => inLightFor(primary, v, onLacquer);
  const [lacquer1, lacquer3] = [panel(pale ? 0.5 : 0.16), panel(pale ? -0.16 : -0.62)];
  let onLacquer2 = onLacquer;
  for (let part = 0.3; part > 0.02 && onLacquer2 === onLacquer; part -= 0.04) {
    const softer = mix(onLacquer, primary, part);
    if ([lacquer1, primary, lacquer3].every((c) => contrast(softer, c) >= 4.8)) onLacquer2 = softer;
  }
  /** Seen on white and on the night alike: no petal is as white or as black as those. */
  const seen = (hex: string, v: number) => {
    const { l, c, h } = lchOf(inLight(hex, v));
    return hexOf({ l: Math.min(0.9, Math.max(0.34, l)), c, h });
  };
  const run = (light: readonly number[]) =>
    // Petals of the accent, then of the primary: between two far hues there is only mud.
    [[accent, 0, 0], [accent, 22, 1], [accent, 62, 2], [primary, 62, 3], [primary, 100, 4]].map(([hex, at, i]) => `${seen(hex as string, light[i as number]!)} ${at}%`).join(", ");
  const [lit, shade] = [run([0.66, 0.3, 0.06, 0.12, 0.42]), run([0.1, -0.2, -0.5, -0.4, -0.05])];
  return {
    ink,
    ink2: dark(0.33, 0.07),
    ink3: dark(0.42, 0.06),
    silk: dark(0.77, 0.045),
    lacquer1,
    lacquer2: primary,
    lacquer3,
    glow: inLight(primary, 0.35),
    onLacquer,
    onLacquerLow: mix(onLacquer, primary, 0.16),
    under: pale ? "#ffffffb3" : OWN.under,
    onLacquer2,
    fold1: inLight(primary, 0.5),
    fold2: inLight(primary, -0.9),
    vivid1: inLightFor(accent, onVivid === WHITE ? -0.45 : -0.22, onVivid),
    vivid2: accent,
    onVivid,
    fold3: inLight(accent, 0.6),
    fold4: inLight(accent, -0.8),
    lit,
    shade,
    four: lit,
    fourShade: shade,
    night1: dark(0.34, 0.15),
    night2: dark(0.22, 0.1),
    night3: dark(0.12, 0.05),
    blaze1: seen(accent, 0),
    blaze2: seen(primary, -0.1),
    side: `${inLight(accent, 0.45)} 0%, ${accent} 14%, ${inLight(accent, -0.55)} 55%, ${dark(0.16, 0.06)} 100%`,
  };
}

function themeOf({ state, colours }: PaletteContext): Theme {
  const theme = colours ? fromTwo(colours.primary, colours.accent) : OWN;
  const own: readonly [SideColours, SideColours] =
    colours && !alike(colours.primary, colours.accent)
      ? [{ main: colours.primary, trim: colours.accent }, { main: colours.accent, trim: colours.primary }]
      : SIDES;
  const [one, two] = sideColours(state, own);
  return { ...theme, main1: one.main, trim1: one.trim, main2: two.main, trim2: two.trim };
}

export const vars = (ctx: PaletteContext): Record<string, string> => Object.fromEntries(Object.entries(themeOf(ctx)).map(([name, value]) => [`--ws-${name}`, value]));

/** What shared parts read: the hold screen. */
export function palette(ctx: PaletteContext): OverlayPalette {
  const t = themeOf(ctx);
  return {
    bar: t.lacquer2,
    barText: t.onLacquer,
    barMuted: t.onLacquer2,
    panel: t.lacquer3,
    panelText: t.onLacquer,
    panelMuted: t.onLacquer2,
    card: WHITE,
    cardText: t.ink,
    cardMuted: t.ink3,
    cardLine: t.silk,
    accent: t.vivid2,
    accentText: t.onVivid,
    line: t.glow,
    shadow: "0 8px 24px rgba(4, 8, 42, 0.45)",
    team1: t.main1,
    team1Text: lettersOn(t.main1, t.trim1),
    team2: t.main2,
    team2Text: lettersOn(t.main2, t.trim2),
  };
}

const FIRST = { ...OWN, main1: SIDES[0].main, trim1: SIDES[0].trim, main2: SIDES[1].main, trim2: SIDES[1].trim };

/** The colours of the stage this is drawn on. */
export function useTheme(): Theme {
  const style = useStageStyle() as Record<string, string> | null;
  return useMemo(() => (style ? (Object.fromEntries(Object.keys(FIRST).map((name) => [name, style[`--ws-${name}`]])) as unknown as Theme) : FIRST), [style]);
}
