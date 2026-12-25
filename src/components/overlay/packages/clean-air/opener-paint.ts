/** What the opener is painted from: two silks as high as the picture, and the clean air between them. */

import type { Dye } from "./colours";
import { clothOf, light, piece, shade, silk, threads, trace, turned, veil, type Ctx, type Folds, type Line, type Material, type Shape } from "./paint";
import { paintInk } from "./plate";
import { paintRing } from "./medal";

const [W, H] = [1920, 1080];
const NIGHT = "#030818";

const FOLDS: Folds = [
  [0, 0.1, 0.04], [0.1, 0.02, 0], [0.2, -0.08, -0.02], [0.31, 0.03, 0.05], [0.35, 0.1, 0.1],
  [0.35001, -0.1, -0.04], [0.42, -0.03, 0.03], [0.5, 0.13, 0.16],
  [0.50001, -0.17, -0.06], [0.62, -0.05, 0.02], [0.75, 0.15, 0.17],
  [0.75001, -0.2, -0.12], [0.87, -0.05, -0.02], [0.95, 0.06, 0.08], [1, -0.08, -0.04],
];

/** From the foot of the picture up, and over to its head. */
const line = (x: number, up: number, far: number, w: number): Line => [
  x, H + 10, x + 150, 800, x + 20 + w * 0.1, up + 170, x + 330 + w, up, x + 620 + w, up - 130, far - 420, -10, far, -70,
];
const HEM = line(640, 190, 1960, 190);
const CLOTH = clothOf([[0, line(-900, -620, 700, 0)], [0.35, line(180, -260, 1200, 40)], [0.5, line(430, -60, 1560, 90)], [1, HEM]]);

/** The dark ground, a light in it, and the fine lines of the air from one silk to the other. */
export function paintLens(ctx: Ctx, { ink, lamp, one, two }: { ink: Material; lamp: string; one: Dye; two: Dye }) {
  ctx.fillStyle = ink.face[1];
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = light(ctx, 960, 540, 640, [[0, veil(lamp, 0.85)], [1, veil(lamp, 0)]]);
  ctx.fillRect(0, 0, W, H);
  const air = clothOf([[0, HEM], [1, turned(HEM.map((v, i) => (i % 2 ? H : W) - v))]]);
  threads(ctx, air, [0.06, 0.12, 0.19, 0.27, 0.36, 0.64, 0.73, 0.81, 0.88, 0.94].map((p) => ({ p, width: 1.6, colour: shade((p < 0.5 ? one : two).live, 0.2), part: 0.8 * Math.abs(p - 0.5) })));
}

/** One side's silk; the second one's is the same, the other way round. */
export function paintCurtain(ctx: Ctx, { dye, back }: { dye: Dye; back: boolean }) {
  if (back) {
    ctx.translate(W, H);
    ctx.rotate(Math.PI);
  }
  // Its shadow in the air between them.
  ctx.save();
  ctx.shadowColor = veil(NIGHT, 0.85);
  ctx.shadowBlur = 90 * Math.abs(ctx.getTransform().a);
  ctx.beginPath();
  trace(ctx, HEM);
  ctx.lineTo(-300, -300);
  ctx.lineTo(-300, H + 300);
  ctx.fill();
  ctx.restore();
  silk(ctx, { cloth: CLOTH, folds: FOLDS, colour: dye.silk, light: [0, 0, 1700, 0], steps: 220 });
  threads(ctx, CLOTH, [[0.35, 3, 0.8], [0.5, 5, 1], [0.75, 4, 0.95], [1, 3, 0.8]].map(([p, width, part]) => ({ p: p!, width: width!, colour: dye.trim, part })));
  // The picture's corners are dark.
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = light(ctx, 960, 540, 1240, [[0, veil(NIGHT, 0)], [0.5, veil(NIGHT, 0)], [1, veil(NIGHT, 0.62)]]);
  ctx.fillRect(0, 0, W, H);
}

/** What a side's name stands on: a belt of its own colour, between two of its seams. */
export function paintBelt(ctx: Ctx, { shape, dye }: { shape: Shape; dye: Dye }) {
  const { y, h } = shape;
  piece(ctx, shape, { face: [shade(dye.silk, 0.05), dye.silk, shade(dye.silk, -0.1)], foot: shade(dye.silk, -0.34), rim: [0.9, 0.35, 0.2, 0.35] }, () => {
    ctx.fillStyle = dye.trim;
    for (const at of [y + 5, y + h - 8]) ctx.fillRect(-200, at, 2400, 3);
  });
}

/** The ball between the two, of ink. */
export function paintVersus(ctx: Ctx, { ink, lamp }: { ink: Material; lamp: string }) {
  ctx.translate(96, 96);
  paintRing(ctx, 96);
  ctx.beginPath();
  ctx.arc(0, 0, 85, 0, 2 * Math.PI);
  ctx.clip();
  paintInk(ctx, { shape: { y: -90, h: 180, left: { x: -90 }, right: { x: 90 } }, ink, lamp });
}
