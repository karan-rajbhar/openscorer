/** What a card about one person is painted from: one plate, divided by the S. */

import type { Dye } from "../colours";
import { outline, piece, rim, shade, shadow, swing, swingAt, trace, veil, type Ctx, type End, type Material, type Shape } from "../paint";
import { field, paintInk, paintSweep, seam } from "../plate";
import { drape, pearlSilk, ROUND } from "./card-paint";

/** Where the plate begins. */
export const LEFT = 150;

export interface Plan {
  y: number;
  /** Of all of it, of its head, of what is under that. */
  h: number;
  head: number;
  body: number;
  /** The S that goes through all of it: beside the photo, between the figure and the facts, at the end. */
  cuts: { photo: number; facts: number | null; end: number };
  lean: number;
}

export const cutAt = ({ y, h, lean }: Plan, mid: number): End => ({ mid, lean, y, h });
/** How far aside from its middle the S is at a height. */
export const asideAt = ({ y, h, lean }: Plan, at: number) => swingAt(0, lean, (at - y) / h);

/** Where there is no photo: the side's silk, for its crest to stand on. */
export function paintPanel(ctx: Ctx, { shape, w, dye }: { shape: Shape; w: number; dye: Dye }) {
  const { y, h } = shape;
  piece(ctx, shape, { face: [shade(dye.silk, 0.04), dye.silk, shade(dye.silk, -0.1)], foot: shade(dye.silk, -0.3), rim: [0.95, 0.5, 0.3, 0.3] }, () => drape(ctx, { x: LEFT - 60, y, w: w + 100, h }, dye));
}

/** Between the photo and the plates. */
export const paintSeam = (ctx: Ctx, { y, h, cuts, lean }: Plan) => seam(ctx, { y, h }, cuts.photo, lean);

/** The head: the side's silk under the name, ink after it. The rest: the figure on ink, the facts on pearl. `rows`: how many of them stand in each. */
export function paintPlates(ctx: Ctx, { plan, zone, rows, ink, pearl: mat, lamp, dye }: { plan: Plan; zone: number; rows: readonly number[]; ink: Material; pearl: Material; lamp: string; dye: Dye }) {
  const { y, h, head, body, cuts, lean } = plan;
  const [left, right] = [cutAt(plan, cuts.photo), cutAt(plan, cuts.end)];
  // All of it is one plate with the photo: from its S on, and no shadow on it.
  ctx.clip(new Path2D(`${outline({ y, h, left, right: { x: 2000 }, round: 0.01 })}M${cuts.photo + lean / 2} 0H1920V${y}H0ZM${cuts.photo - lean / 2} ${y + h}H1920V1080H0Z`));
  const whole: Shape = { y, h, left: { x: LEFT, round: ROUND }, right, round: ROUND };
  const path = new Path2D(outline(whole));
  shadow(ctx, path);
  ctx.save();
  ctx.translate(0, 3);
  ctx.fillStyle = ink.foot;
  ctx.fill(path);
  ctx.restore();
  ctx.clip(path);
  const top: Shape = { y, h: head, left, right, round: 0.01 };
  paintInk(ctx, { shape: top, ink, lamp });
  const x = cuts.photo + asideAt(plan, y + head / 2);
  paintSweep(ctx, { shape: top, ink, at: { x, y, h: head, zone: zone - x, reach: zone - x + 620 }, dye, steps: 110 });
  if (body) paintUnder(ctx, plan, { shape: { ...top, y: y + head, h: body }, rows, ink, mat, lamp });
  rim(ctx, path, whole, ink);
}

function paintUnder(ctx: Ctx, plan: Plan, { shape, rows, ink, mat, lamp }: { shape: Shape; rows: readonly number[]; ink: Material; mat: Material; lamp: string }) {
  if (!rows.length) return paintInk(ctx, { shape, ink, lamp });
  const { y, h, body, cuts, lean } = plan;
  const from = cuts.facts ?? cuts.photo;
  piece(ctx, shape, mat, () => {
    ctx.save();
    ctx.translate(from - lean, shape.y);
    pearlSilk(ctx, cuts.end - from + 2 * lean, body);
    ctx.restore();
    if (cuts.facts) {
      field(ctx, { y: shape.y, h: body, left: cutAt(plan, cuts.photo - 60), right: cutAt(plan, cuts.facts) }, ink, 0.2);
      seam(ctx, { y, h }, cuts.facts, lean);
    }
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = veil("#0b1233", 0.24);
    const high = body / rows.length;
    for (const [r, columns] of rows.entries()) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, shape.y + r * high + 30, 1920, high - 60);
      ctx.clip();
      for (let i = 1; i < columns; i++) {
        ctx.beginPath();
        trace(ctx, swing(from + ((cuts.end - from) * i) / columns, y, h, lean));
        ctx.stroke();
      }
      ctx.restore();
    }
  });
}
