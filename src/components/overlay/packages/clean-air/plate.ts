/**
 * What the pieces are painted from: ink with the light in it, and silk that
 * comes in at an end of a piece, carries a code or a name there, and runs
 * out thin along its upper edge.
 */

import type { Dye } from "./colours";
import { clothOf, fall, light, outline, piece, rim, shade, silk, swing, threads, trace, turned, veil, type Cloth, type Ctx, type End, type Folds, type Line, type Material, type Shape } from "./paint";

const WHITE = "#ffffff";
const NIGHT = "#030818";

const FOLDS: Folds = [
  [0, 0.07, 0.06], [0.12, 0.03, 0.02], [0.3, -0.09, 0], [0.43, -0.02, 0.08], [0.5, 0.12, 0.16],
  [0.50001, -0.17, -0.06], [0.62, -0.05, 0.02], [0.75, 0.15, 0.17],
  [0.75001, -0.2, -0.12], [0.87, -0.05, -0.02], [0.95, 0.06, 0.08], [1, -0.06, -0.02],
];

export interface Sweep {
  /** The end it comes in at, in the middle of the cut. */
  x: number;
  y: number;
  h: number;
  /** From there to its first seam: what stands on the silk is before it. */
  zone: number;
  /** How far its tail runs. */
  reach: number;
}

/** From the foot of the piece up to its head, and along that. */
function sweep({ x, y, h, zone, reach }: Sweep): { cloth: Cloth; hem: Line } {
  const k = h / 88;
  const line = (u: number, up: number, far: number): Line => [
    u, y + h + 1, u + 24 * k, y + 60 * k, u + 4 * k, y + (up + 10) * k, u + 60 * k, y + up * k,
    u + 146 * k, y + (up - 11) * k, x + far - 200 * k, y - k, x + far, y - 5 * k,
  ];
  const hem = line(x + zone + 3 * k, 14, reach);
  return {
    cloth: clothOf([[0, line(x - 60 * k, -46, 260 * k)], [0.5, line(x + zone - 31 * k, -3, zone + (reach - zone) * 0.62)], [1, hem]]),
    hem,
  };
}

/** Light on the upper half of a piece, as on glass. */
function gloss(ctx: Ctx, { y, h }: Pick<Shape, "y" | "h">, part = 0.12) {
  ctx.fillStyle = fall(ctx, y, h / 2, [[0, veil(WHITE, part)], [1, veil(WHITE, part / 10)]]);
  ctx.fillRect(-2000, y, 6000, h / 2);
}

/** Ink, a lamp in it. */
export function paintInk(ctx: Ctx, { shape, ink, lamp }: { shape: Shape; ink: Material; lamp: string }, inside?: () => void) {
  piece(ctx, shape, ink, () => {
    const { y, h, left, right } = shape;
    const [x0, x1] = [left, right].map((e) => ("x" in e ? e.x : e.mid)) as [number, number];
    ctx.save();
    ctx.translate(x0 + (x1 - x0) * 0.42, y + h / 2);
    ctx.scale((x1 - x0) / 2, h / 2);
    ctx.fillStyle = light(ctx, 0, 0, 1, [[0, veil(lamp, 0.4)], [1, veil(lamp, 0)]]);
    ctx.fillRect(-2, -1, 4, 2);
    ctx.restore();
    inside?.();
    gloss(ctx, shape);
  });
}

/** The fine lines of the air between the silks at both ends of a plate. */
export function paintAir(ctx: Ctx, one: Sweep & { dye: Dye }, two: Sweep & { dye: Dye }) {
  const back = sweep({ ...two, x: 0 }).hem;
  const line = clothOf([[0, sweep(one).hem], [1, turned(back.map((v, i) => (i % 2 ? 2 * two.y + two.h - v : two.x - v)))]]);
  threads(ctx, line, [0.05, 0.11, 0.18, 0.26, 0.35, 0.65, 0.74, 0.82, 0.89, 0.95].map((p) => ({ p, width: 1, colour: shade((p < 0.5 ? one : two).dye.live, 0.22), part: 0.75 * Math.abs(p - 0.5) })));
}

/** The seam between two fields of one piece: an S as long as the whole piece, a dark line and the light beside it. */
export function seam(ctx: Ctx, { y, h }: Pick<Shape, "y" | "h">, mid: number, lean: number) {
  for (const [dx, colour, width] of [[-0.6, veil(NIGHT, 0.55), 2], [1, veil(WHITE, 0.4), 1.3]] as const) {
    ctx.beginPath();
    trace(ctx, swing(mid + dx, y, h, lean));
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.stroke();
  }
}

/** A part of a piece in another material, between two seams of the whole. */
export function field(ctx: Ctx, { y, h, left, right }: { y: number; h: number; left: End; right: End }, { face }: Pick<Material, "face">, part = 0.7) {
  const path = new Path2D(outline({ y, h, left, right, round: 0.01 }));
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = fall(ctx, y, h, [[0, face[0]], [0.45, face[1]], [1, face[2]]]);
  ctx.fill(path);
  ctx.lineWidth = 3;
  ctx.strokeStyle = veil(WHITE, part);
  ctx.stroke(new Path2D(`M-9999 ${y}H9999`));
  ctx.restore();
}

/** The silk in a piece. `back`: it comes in at the right end, the other way round. */
export function paintSweep(ctx: Ctx, { shape, ink, at, dye, back = false, steps = 88 }: { shape: Shape; ink: Material; at: Sweep; dye: Dye; back?: boolean; steps?: number }) {
  const path = new Path2D(outline(shape));
  const { y, h, reach } = at;
  const k = Math.min(2, h / 88);
  ctx.save();
  ctx.clip(path);
  ctx.save();
  if (back) {
    ctx.translate(at.x, 2 * y + h);
    ctx.rotate(Math.PI);
  }
  const x = back ? 0 : at.x;
  const { cloth, hem } = sweep({ ...at, x });
  // It lies over what is there.
  ctx.save();
  ctx.shadowColor = veil(NIGHT, 0.75);
  ctx.shadowBlur = 9 * ctx.getTransform().m11 * (back ? -1 : 1);
  ctx.fillStyle = dye.silk;
  ctx.beginPath();
  trace(ctx, hem);
  ctx.lineTo(x - 200, y - 200);
  ctx.lineTo(x - 200, y + h + 1);
  ctx.fill();
  ctx.restore();
  silk(ctx, { cloth, folds: FOLDS, colour: dye.silk, light: [x, 0, x + Math.max(reach, 420) * 0.9, 0], steps });
  threads(ctx, cloth, [[0.5, 1.7, 0.95], [0.75, 1.3, 0.8], [1, 1, 0.55]].map(([p, width, part]) => ({ p: p!, width: width! * k, colour: dye.trim, part })));
  ctx.restore();
  // What lies over the whole piece lies over its silk too.
  ctx.globalCompositeOperation = "source-atop";
  gloss(ctx, shape);
  rim(ctx, path, shape, ink);
  ctx.restore();
}
