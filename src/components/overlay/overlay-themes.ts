/**
 * The looks of the graphics by id, and the colours behind them.
 *
 * A match's stream has the three looks of `packages/manifest.ts`; whatever
 * else a saved link or a stored setting names is drawn in the nearest of
 * them. An auction's big screen keeps the app's own navy (`Standard`).
 *
 * Text on any chosen colour is picked for contrast (WCAG AA, 4.5:1). What is
 * shared between looks (the hold screen, the auction) reads its colours from
 * the `--ov-*` variables {@link overlayThemeVars} sets.
 *
 * The figures are fixed hex copies of the light-mode tokens, so a graphic
 * looks the same in OBS and in a dark-mode preview.
 */

import type { CSSProperties } from "react";
import { AUCTION_LOOK, isPackageId, PACKAGE_MANIFEST } from "./packages/manifest";

export interface OverlayThemeOption {
  id: string;
  label: string;
  description: string;
}

/** The looks a producer can pick, in the order they are offered. */
export const OVERLAY_THEMES: readonly OverlayThemeOption[] =
  PACKAGE_MANIFEST.map(({ id, label, description }) => ({
    id,
    label,
    description,
  }));

/** The look a new stream starts with. */
export const DEFAULT_OVERLAY_THEME = "franchise-night";

/**
 * Looks there were once: links in OBS and stored settings still name them,
 * and each is drawn in the look nearest to it. Any other id: the default.
 */
export const FORMER_THEMES: ReadonlyMap<string, string> = new Map([
  ["light", "world-event"],
  ["minimal", "world-event"],
  ["hundred-ball", "summer-bash"],
  ["thehundred", "summer-bash"],
  ["volt", "summer-bash"],
]);

/**
 * A look's id from a URL, a command or storage (today's, a former one or
 * unknown), for a match's stream.
 */
export function resolveOverlayTheme(id: string | null | undefined): string {
  const key = id?.trim().toLowerCase() ?? "";
  if (isPackageId(key)) return key;
  return FORMER_THEMES.get(key) ?? DEFAULT_OVERLAY_THEME;
}

/** The same for an auction's big screen, which starts in the app's own navy. */
export function resolveAuctionTheme(id: string | null | undefined): string {
  const key = id?.trim().toLowerCase() ?? "";
  return isPackageId(key) ? key : AUCTION_LOOK.id;
}

// ---- colour maths ---------------------------------------------------------

/** "#rgb" / "#rrggbb" to [r, g, b] (0-255), or null. */
export function parseHex(hex: string | null | undefined): [number, number, number] | null {
  if (!hex) return null;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1]!;
  if (h.length === 3) h = h.replace(/(.)/g, "$1$1");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: [number, number, number]): string {
  const c = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v)))
      .toString(16)
      .padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** WCAG relative luminance of a colour. */
export function luminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE = "#ffffff";
const BLACK = "#000000";

/**
 * Text colour for a background: the app's navy ink or white when either
 * reaches 4.5:1, else whichever of black and white is higher (one of them
 * always reaches 4.58:1).
 */
export function readableTextOn(bg: string): string {
  const candidates = [TOKENS.ink, WHITE];
  const best = candidates
    .map((c) => ({ c, r: contrastRatio(bg, c) }))
    .sort((x, y) => y.r - x.r)[0]!;
  if (best.r >= 4.5) return best.c;
  return contrastRatio(bg, BLACK) >= contrastRatio(bg, WHITE) ? BLACK : WHITE;
}

/** Mix a colour towards black (amount < 0) or white (amount > 0). */
export function shade(hex: string, amount: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const target = amount < 0 ? 0 : 255;
  const t = Math.min(1, Math.abs(amount));
  return toHex(rgb.map((v) => v + (target - v) * t) as [number, number, number]);
}

/** `hex` at `alpha` as rgba(). */
export function withAlpha(hex: string, alpha: number): string {
  const rgb = parseHex(hex) ?? [0, 0, 0];
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

// ---- palettes -------------------------------------------------------------

/** Light-mode values of the app tokens the overlay uses (globals.css). */
export const TOKENS = {
  /** --primary */
  navy: "#242267",
  /** --primary at 20% lightness: the second tone of the Standard bar. */
  navyDeep: "#1a194d",
  /** --primary in dark mode: the lavender accent on navy. */
  lavender: "#a8abfa",
  /** --primary-soft */
  lavenderSoft: "#e7e8fd",
  /** --foreground */
  ink: "#11132c",
  /** --muted-foreground */
  inkMuted: "#63667e",
  /** --border */
  line: "#e2e4ee",
  /** --background */
  paper: "#fafafd",
} as const;

export interface TeamColours {
  primary?: string | null;
  secondary?: string | null;
}

/**
 * A producer's own two colours for a look, in place of its own: `primary`
 * is the ground of its panels, `accent` what stands out on them.
 */
export interface OwnColours {
  primary: string;
  accent: string;
}

export interface OverlayPalette {
  /** The score bar and card headers. */
  bar: string;
  barText: string;
  barMuted: string;
  /** Its second tone: sub-strips, figure wells, team badges. */
  panel: string;
  panelText: string;
  panelMuted: string;
  /** Card bodies (tables, charts). */
  card: string;
  cardText: string;
  cardMuted: string;
  cardLine: string;
  /** The theme's one accent: striker marker, target chip, sting edge. */
  accent: string;
  accentText: string;
  /** Hairlines on the bar. */
  line: string;
  shadow: string;
  team1: string;
  team1Text: string;
  team2: string;
  team2Text: string;
}

const CARD = {
  card: WHITE,
  cardText: TOKENS.ink,
  cardMuted: TOKENS.inkMuted,
  cardLine: TOKENS.line,
};

/** The app's navy: an auction's big screen. */
export const STANDARD_PALETTE: OverlayPalette = {
  bar: TOKENS.navy,
  barText: WHITE,
  barMuted: withAlpha(WHITE, 0.74),
  panel: TOKENS.navyDeep,
  panelText: WHITE,
  panelMuted: withAlpha(WHITE, 0.74),
  ...CARD,
  accent: TOKENS.lavender,
  accentText: TOKENS.ink,
  line: withAlpha(WHITE, 0.16),
  shadow: "0 2px 10px rgba(8, 9, 30, 0.35)",
  team1: TOKENS.navyDeep,
  team1Text: WHITE,
  team2: TOKENS.navyDeep,
  team2Text: WHITE,
};

/**
 * The light-mode delivery and chart tokens, pinned on overlay graphics so
 * ball chips and charts match the app's light look whatever the page's
 * colour scheme (a dark-mode control room preview included).
 */
const PINNED_TOKENS: Record<string, string> = {
  "--four": "163 94% 24%",
  "--four-foreground": "0 0% 100%",
  "--six": "262 69% 50%",
  "--six-foreground": "0 0% 100%",
  "--wicket": "0 72% 51%",
  "--wicket-foreground": "0 0% 100%",
  "--extra": "26 90% 37%",
  "--extra-foreground": "0 0% 100%",
  "--live": "0 72% 51%",
  "--live-foreground": "0 0% 100%",
  "--series-1": "241 51% 47.6%",
  "--series-2": "17 82% 56.3%",
  "--foreground": "236 45% 12%",
  "--muted": "230 33% 96%",
  "--muted-foreground": "233 12% 44%",
  "--border": "230 25% 91%",
  "--card": "0 0% 100%",
  "--card-foreground": "236 45% 12%",
};

/** CSS variables of a palette (`--ov-*`) plus the pinned app tokens. */
export function overlayThemeVars(palette: OverlayPalette): CSSProperties {
  const vars: Record<string, string> = {
    ...PINNED_TOKENS,
    "--ov-bar": palette.bar,
    "--ov-bar-text": palette.barText,
    "--ov-bar-muted": palette.barMuted,
    "--ov-panel": palette.panel,
    "--ov-panel-text": palette.panelText,
    "--ov-panel-muted": palette.panelMuted,
    "--ov-card": palette.card,
    "--ov-card-text": palette.cardText,
    "--ov-card-muted": palette.cardMuted,
    "--ov-card-line": palette.cardLine,
    "--ov-accent": palette.accent,
    "--ov-accent-text": palette.accentText,
    "--ov-line": palette.line,
    "--ov-shadow": palette.shadow,
    "--ov-team1": palette.team1,
    "--ov-team1-text": palette.team1Text,
    "--ov-team2": palette.team2,
    "--ov-team2-text": palette.team2Text,
  };
  return vars as CSSProperties;
}
