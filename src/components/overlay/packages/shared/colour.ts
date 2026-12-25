/**
 * The colours of a match's two sides, and what a look makes of a colour. A
 * team may have chosen any two, or none: here it is settled what each side
 * goes by, so that nobody takes one for the other. Lighter, darker and mixed
 * is worked out in OKLCH: a yellow stays yellow in the shade, and nothing
 * turns to mud. In and out go "#rrggbb"s.
 */

import type { LiveTeamColours } from "~/lib/firebase/types";
import { contrastRatio, parseHex } from "../../overlay-themes";
import type { LiveMatchState } from "../../types";

/** WCAG: 4.5 to read by, 3 from 40 px on. */
export const contrast = contrastRatio;

/** Lightness 0 to 1, chroma 0 to about 0.3, hue in degrees. */
export interface Lch {
  l: number;
  c: number;
  h: number;
}
type Three = [number, number, number];

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encoded = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (v: number, least: number, most: number) => Math.min(most, Math.max(least, v));

function labOf(hex: string): Three {
  const [r, g, b] = (parseHex(hex) ?? [0, 0, 0]).map((v) => linear(v / 255)) as Three;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Linear red, green and blue; outside 0 to 1 where a screen has no such colour. */
function rgbOf([light, a, b]: Three): Three {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function lchOf(hex: string): Lch {
  const [l, a, b] = labOf(hex);
  return { l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

/** With less chroma where a screen cannot show as much. */
export function hexOf({ l, c, h }: Lch): string {
  const light = clamp(l, 0, 1);
  const turn = (h * Math.PI) / 180;
  for (let chroma = Math.max(0, c); ; chroma = Math.max(0, chroma - 0.004)) {
    const rgb = rgbOf([light, chroma * Math.cos(turn), chroma * Math.sin(turn)]);
    if (chroma > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) continue;
    return `#${rgb.map((v) => Math.round(encoded(clamp(v, 0, 1)) * 255).toString(16).padStart(2, "0")).join("")}`;
  }
}

/** Lighter or darker by `light` (-1 to 1), its chroma times `chroma`, its hue turned by `turn` degrees. */
export function tone(hex: string, light: number, chroma = 1, turn = 0): string {
  const { l, c, h } = lchOf(hex);
  return hexOf({ l: l + light, c: c * chroma, h: h + turn });
}

/** `part` (0 to 1) of the way from `a` to `b`. */
export function mix(a: string, b: string, part: number): string {
  const [x, y] = [labOf(a), labOf(b)];
  const [l, A, B] = x.map((v, i) => v + (y[i]! - v) * part) as Three;
  return hexOf({ l, c: Math.hypot(A, B), h: (Math.atan2(B, A) * 180) / Math.PI });
}

/** What a side goes by: its colour, and the one it is set off with. */
export interface SideColours {
  main: string;
  trim: string;
}

/** Whether two are taken for each other at a glance: a look lights its colours, so mere lightness counts for less. */
export function alike(a: string, b: string): boolean {
  const [x, y] = [labOf(a), labOf(b)];
  return Math.hypot((x[0] - y[0]) * 0.6, x[1] - y[1], x[2] - y[2]) < 0.13;
}

function chosen(team: LiveTeamColours | null | undefined): SideColours | null {
  const [main, second] = [team?.primary, team?.secondary].filter((c): c is string => !!parseHex(c));
  if (!main) return null;
  if (second && !alike(main, second)) return { main, trim: second };
  return { main, trim: lchOf(main).l > 0.72 ? "#101828" : "#ffffff" };
}

/**
 * Both sides' colours: their own, else the look's (`own`, for team 1 and
 * team 2). Where team 2's is too near to team 1's it goes by its second
 * colour, as a side does that brings its other shirts; else by one of the
 * look's.
 */
export function sideColours(state: Pick<LiveMatchState, "team_colors"> | null, own: readonly [SideColours, SideColours]): [SideColours, SideColours] {
  const [one, two] = [chosen(state?.team_colors?.team1), chosen(state?.team_colors?.team2)];
  // Who has chosen none makes way for who has.
  const first = one ?? own.find((c) => !two || !alike(c.main, two.main)) ?? own[0];
  const wishes = [...(two ? [two, { main: two.trim, trim: two.main }] : []), own[1], own[0]];
  return [first, wishes.find((c) => !alike(c.main, first.main)) ?? own[1]];
}
