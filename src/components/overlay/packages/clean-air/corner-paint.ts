/**
 * The score as a block in the corner: the bar's own pieces one above the
 * other (ink with the batting side's silk, pearl for who bats, a strip in the
 * bowling side's colour), cut at both ends by one S as high as all of them.
 */

import type { Dye } from "./colours";
import { paintStrip } from "./bar-paint";
import { outline, piece, shade, silk, swing, swingAt, trace, veil, clothOf, type Ctx, type Material, type Shape } from "./paint";
import { field, paintInk, paintSweep, seam } from "./plate";

export const BLOCK = { width: 600, height: 196 } as const;
const LEAN = 52;
const end = (mid: number) => ({ mid, lean: LEAN, y: 0, h: BLOCK.height });
const row = (y: number, h: number): Shape => ({ y, h, left: end(30), right: end(570), round: 5 });

/** The score; who bats; who bowls. */
export const ROWS = { score: row(0, 82), bat: row(84, 72), bowl: row(158, 38) } as const;
/** Without a score: a row for each side. */
export const SIDES = [row(84, 55), row(141, 55)] as const;

/** Where the plate's S is between the score and what stands beside it. */
const SEAM = 388;

export function paintCornerPlate(ctx: Ctx, { ink, lamp, one }: { ink: Material; lamp: string; one: Dye | null }) {
  const shape = ROWS.score;
  paintInk(ctx, { shape, ink, lamp }, () => {
    if (one) seam(ctx, shape, SEAM, 30);
  });
  if (one) paintSweep(ctx, { shape, ink, at: { x: 44, y: 0, h: 82, zone: 141, reach: 420 }, dye: one });
}

/** What is needed: the lower half, from the seam to the end. */
export function paintCornerField(ctx: Ctx, { mat, whole }: { mat: Material; whole: boolean }) {
  ctx.clip(new Path2D(outline(ROWS.score)));
  field(ctx, { y: 41, h: 41, left: whole ? { x: -20 } : { mid: SEAM, lean: 30, y: 0, h: 82 }, right: { x: 620 } }, mat);
}

/** Pearl for both batters, or for a side. */
export function paintSheet(ctx: Ctx, { shape, mat, dye }: { shape: Shape; mat: Material; dye: Dye }) {
  piece(ctx, shape, mat, () => {
    const { y, h } = shape;
    const cloth = clothOf([[0, [0, y - 30, 200, y - 20, 300, y - 26, 600, y - 40]], [0.5, [0, y + h * 0.7, 200, y + h * 0.3, 380, y + h * 0.5, 600, y - 10]], [1, [0, y + h * 1.6, 200, y + h * 1.2, 380, y + h * 1.3, 600, y + h]]]);
    silk(ctx, { cloth, folds: [[0, 0.03, 0.02], [0.5, -0.05, -0.03], [0.5001, 0.03, 0.02], [1, -0.07, -0.05]], colour: "#eef2fa", light: [0, 0, 600, 0], steps: 30 });
    for (const i of [0, 1, 2]) {
      ctx.beginPath();
      trace(ctx, swing(570 - 8 - i * 7, 0, BLOCK.height, LEAN));
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = veil(shade(dye.strip, 0.1), 0.6 - i * 0.18);
      ctx.stroke();
    }
  });
}

/** A whole row in a side's colour. */
export function paintSideRow(ctx: Ctx, { shape, mat, dye }: { shape: Shape; mat: Material; dye: Dye }) {
  const { y, h } = shape;
  piece(ctx, shape, mat, () => paintStrip(ctx, { x: swingAt(30, LEAN, (y + h) / BLOCK.height) - 32, y, h, back: false, dye }));
}
