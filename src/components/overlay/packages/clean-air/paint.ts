/**
 * How Clean Air is drawn. It knows two shapes, a ball (a circle) and its way
 * through the air (an S), and three materials: porcelain, ink and silk. All
 * of it is painted onto canvases, once: what stands beside a video for eight
 * hours costs nothing there, and what comes and goes moves as one picture.
 */

import { hexOf, lchOf } from "../shared";

export type Ctx = CanvasRenderingContext2D;

/** A line of curves: where it begins, then six numbers for each part. */
export type Line = readonly number[];

const between = (a: number, b: number, t: number) => a + (b - a) * t;

/** The same line from its other end. */
export function turned(line: Line): number[] {
  const out: number[] = [];
  for (let i = line.length - 2; i >= 0; i -= 2) out.push(line[i]!, line[i + 1]!);
  return out;
}

export function trace(ctx: Pick<Ctx, "moveTo" | "lineTo" | "bezierCurveTo">, line: Line, joined = false) {
  if (joined) ctx.lineTo(line[0]!, line[1]!);
  else ctx.moveTo(line[0]!, line[1]!);
  for (let i = 2; i < line.length; i += 6) ctx.bezierCurveTo(line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!, line[i + 4]!, line[i + 5]!);
}

// ---- the S, and pieces that end in it -------------------------------------------

/** The S: `mid` where it is half way down, `lean` how far its head is to the right of its foot. */
export const swing = (mid: number, y: number, h: number, lean: number): number[] => [
  mid + lean / 2, y, mid + lean / 2, y + h / 3, mid - lean / 2, y + (2 * h) / 3, mid - lean / 2, y + h,
];

/** Where the S is at `at` (0 its head, 1 its foot). */
export const swingAt = (mid: number, lean: number, at: number) => mid + lean / 2 - lean * (3 * at * at - 2 * at ** 3);

/** The part of one curve from `t0` to `t1`. */
function part(line: Line, t0: number, t1: number): number[] {
  const split = (l: Line, t: number): [number[], number[]] => {
    let points = [0, 2, 4, 6].map((i) => [l[i]!, l[i + 1]!] as const);
    const [head, tail] = [[points[0]!], [points[3]!]];
    while (points.length > 1) {
      points = points.slice(1).map((p, i) => [between(points[i]![0], p[0], t), between(points[i]![1], p[1], t)] as const);
      head.push(points[0]!);
      tail.unshift(points.at(-1)!);
    }
    return [head.flat(), tail.flat()];
  };
  return split(split(line, t0)[1], (t1 - t0) / (1 - t0))[0];
}

/** How a piece ends: straight, or in the S. `y` and `h`: the S is that of something larger, two rows one above the other. */
export type End = { x: number; round?: number } | { mid: number; lean: number; y?: number; h?: number };

export interface Shape {
  y: number;
  h: number;
  left: End;
  right: End;
  /** Of its corners. */
  round?: number;
}

/** Its outline as an SVG path. */
export function outline({ y, h, left, right, round = 7 }: Shape): string {
  const n = (v: number) => Math.round(v * 100) / 100;
  const at = (x: number, to: number) => `${n(x)} ${n(to)}`;
  const curve = (l: readonly number[]) => `C${l.slice(2).map(n).join(" ")}`;
  const end = (e: End) => {
    if ("x" in e) return { top: e.x, foot: e.x, r: e.round ?? round, s: null };
    const [from, over] = [e.y ?? y, e.h ?? h];
    const s = part(swing(e.mid, from, over, e.lean), Math.max(0, (y - from) / over), Math.min(1, (y + h - from) / over) - 1e-9);
    return { top: s[0]!, foot: s[6]!, r: round, s: part(s, round / h, 1 - round / h) };
  };
  const [l, r] = [end(left), end(right)];
  const down = r.s
    ? `Q${at(r.top, y)} ${at(r.s[0]!, r.s[1]!)}${curve(r.s)}Q${at(r.foot, y + h)} `
    : `Q${at(r.top, y)} ${at(r.top, y + r.r)}V${n(y + h - r.r)}Q${at(r.foot, y + h)} `;
  const up = l.s && turned(l.s);
  return [
    `M${at(l.top + l.r, y)}L${at(r.top - r.r, y)}`,
    down,
    `${at(r.foot - r.r, y + h)}L${at(l.foot + l.r, y + h)}`,
    up ? `Q${at(l.foot, y + h)} ${at(up[0]!, up[1]!)}${curve(up)}Q${at(l.top, y)} ` : `Q${at(l.foot, y + h)} ${at(l.foot, y + h - l.r)}V${n(y + l.r)}Q${at(l.top, y)} `,
    `${at(l.top + l.r, y)}Z`,
  ].join("");
}

/** The three tones of a material's face, its foot, and the light along its edge. */
export interface Material {
  face: readonly [string, string, string];
  foot: string;
  /** How strong that light is: at the head, a little below, further down, at the foot. */
  rim: readonly [number, number, number, number];
}

/** "#rrggbb" that lets something through. */
export const veil = (hex: string, part: number) => hex + Math.round(part * 255).toString(16).padStart(2, "0");

type Stops = ReadonlyArray<readonly [at: number, colour: string]>;

const filled = (g: CanvasGradient, stops: Stops) => {
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  return g;
};

/** A colour that changes from `y` downwards. */
export const fall = (ctx: Ctx, y: number, h: number, stops: Stops) => filled(ctx.createLinearGradient(0, y, 0, y + h), stops);

/** One that changes from a point outwards. `from`: where the brightest spot is. */
export const light = (ctx: Ctx, x: number, y: number, r: number, stops: Stops, from: readonly [number, number] = [x, y]) =>
  filled(ctx.createRadialGradient(from[0], from[1], 0, x, y, r), stops);

/** What a piece throws on the picture: one wide and soft, one close to it. `size`: of something larger than a piece of the bar. */
export function shadow(ctx: Ctx, path: Path2D, part = 0.45, size = 1) {
  // Only the shadow: what throws it stands far outside. (Its measures are those of the canvas, whatever that is scaled by.)
  const k = ctx.getTransform().a;
  ctx.save();
  ctx.translate(-9999, 0);
  ctx.shadowOffsetX = 9999 * k;
  ctx.shadowColor = veil("#030818", part);
  for (const [blur, drop] of [[20, 10], [5, 4]] as const) {
    ctx.shadowBlur = blur * k;
    ctx.shadowOffsetY = drop * size * k;
    ctx.fill(path);
  }
  ctx.restore();
}

/** A piece of one material: its shadow, a foot of 3 px, the face, what lies in it, the light along its edge. */
export function piece(ctx: Ctx, shape: Shape, mat: Material, inside?: () => void) {
  const path = new Path2D(outline(shape));
  const { y, h } = shape;
  shadow(ctx, path);
  ctx.save();
  ctx.translate(0, 3);
  ctx.fillStyle = mat.foot;
  ctx.fill(path);
  ctx.restore();
  ctx.fillStyle = fall(ctx, y, h, [[0, mat.face[0]], [0.5, mat.face[1]], [1, mat.face[2]]]);
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  inside?.();
  rim(ctx, path, shape, mat);
  ctx.restore();
}

/** The light along a piece's edge (its outer half falls outside of the piece). */
export function rim(ctx: Ctx, path: Path2D, { y, h }: Pick<Shape, "y" | "h">, { rim }: Pick<Material, "rim">) {
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = fall(ctx, y, h, [[0, veil("#ffffff", rim[0])], [0.22, veil("#ffffff", rim[1])], [0.8, veil("#ffffff", rim[2])], [1, veil("#ffffff", rim[3])]]);
  ctx.stroke(path);
}

// ---- silk -----------------------------------------------------------------------

/** A cloth: the line of its thread `p`, from 0 (one hem) to 1 (the other). */
export type Cloth = (p: number) => Line;

/** The same in a few lines, and all between them as smooth as those are. */
export function clothOf(guides: ReadonlyArray<readonly [p: number, line: Line]>): Cloth {
  return (p) => {
    const i = Math.max(1, guides.findIndex((g) => g[0] >= p));
    const [[p0, a], [p1, b]] = [guides[i - 1]!, guides[i]!];
    const [before, after] = [guides[i - 2], guides[i + 1]];
    const h = p1 - p0;
    const t = (p - p0) / h;
    return a.map((v, k) => {
      const u = b[k]!;
      const into = before ? ((u - before[1][k]!) / (p1 - before[0])) * h : u - v;
      const out = after ? ((after[1][k]! - v) / (after[0] - p0)) * h : u - v;
      return (2 * t ** 3 - 3 * t * t + 1) * v + (t ** 3 - 2 * t * t + t) * into + (3 * t * t - 2 * t ** 3) * u + (t ** 3 - t * t) * out;
    });
  };
}

/** Cloth in the wind: how high thread `p` hangs at `u` (0 to 1) of the way from `x0` to `x1`. */
export function flag(y: (u: number, p: number) => number, x0 = -60, x1 = 1980, points = 16): Cloth {
  return (p) => {
    const at = Array.from({ length: points + 1 }, (_, i) => [between(x0, x1, i / points), y(i / points, p)] as const);
    const out: number[] = [...at[0]!];
    for (let i = 0; i < points; i++) {
      const [a, b, c] = [at[i - 1] ?? at[i]!, at[i]!, at[i + 1]!];
      const d = at[i + 2] ?? c;
      out.push(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
    }
    return out;
  };
}

/** Light and shade of a cloth: at thread `p` how much lighter or darker, from one end of the threads to the other. Two rows close to each other are the edge of a fold. */
export type Folds = ReadonlyArray<readonly [p: number, ...tones: number[]]>;

export function tonesAt(folds: Folds, p: number): number[] {
  const i = folds.findIndex((f) => f[0] >= p);
  if (i <= 0) return folds.at(i)!.slice(1);
  const [a, b] = [folds[i - 1]!, folds[i]!];
  const t = (p - a[0]) / (b[0] - a[0] || 1);
  return a.slice(1).map((v, k) => between(v, b[k + 1]!, t * t * (3 - 2 * t)));
}

/** A colour in the light and in the shade of a fold. Lighter it goes towards the sun (yellow), darker towards the evening (indigo), as on real cloth: a dark yellow is amber, never olive. */
export function dyeOf(hex: string): (tone: number) => string {
  const { l, c, h } = lchOf(hex);
  return (tone) => {
    const d = l < 0.3 ? (tone > 0 ? tone * 1.5 + 0.04 : tone * 0.4) : tone;
    if (c < 0.03) return hexOf({ l: l + d, c: Math.max(c, d < 0 && l > 0.8 ? 0.022 : 0.012), h: 262 });
    const far = Math.min(1, Math.abs(d) / 0.3);
    const turn = (((d > 0 ? 100 : 282) - h + 540) % 360) - 180;
    return hexOf({ l: l + d, c: c * (d > 0 ? 1 - 0.08 * far : Math.max(0.45, (l + d) / l) ** 0.5), h: h + turn * 0.16 * far });
  };
}

export const shade = (hex: string, tone: number) => dyeOf(hex)(tone);

export interface Silk {
  cloth: Cloth;
  folds: Folds;
  colour: string;
  /** The light falls along this line, from the threads' beginning to their end. */
  light: readonly [x0: number, y0: number, x1: number, y1: number];
  /** So many strips, each with a light of its own: as fine that none is seen. */
  steps: number;
  /** Only the threads from here to there. */
  from?: number;
  to?: number;
}

export function silk(ctx: Ctx, { cloth, folds, colour, light, steps, from = 0, to = 1 }: Silk) {
  const dye = dyeOf(colour);
  const at = (i: number) => between(from, to, Math.min(1, i / steps));
  for (let i = 0; i < steps; i++) {
    const tones = tonesAt(folds, at(i + 0.5));
    const g = ctx.createLinearGradient(...light);
    tones.forEach((t, k) => g.addColorStop(k / (tones.length - 1), dye(t)));
    ctx.fillStyle = g;
    ctx.beginPath();
    trace(ctx, cloth(at(i)));
    // Under the next one too: no gap shows between them.
    trace(ctx, turned(cloth(at(i + 2))), true);
    ctx.closePath();
    ctx.fill();
  }
}

/** Fine lines along the threads: a cloth's seams, the air around it. */
export function threads(ctx: Ctx, cloth: Cloth, lines: ReadonlyArray<{ p: number; width: number; colour: string | CanvasGradient; part?: number }>) {
  ctx.save();
  for (const { p, width, colour, part: strength = 1 } of lines) {
    ctx.beginPath();
    trace(ctx, cloth(p));
    ctx.lineWidth = width;
    ctx.globalAlpha = strength;
    ctx.strokeStyle = colour;
    ctx.stroke();
  }
  ctx.restore();
}
