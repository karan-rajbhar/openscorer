/** What a card about one person is painted from. */

import type { Dye } from "../colours";
import { clothOf, flag, outline, piece, shade, silk, swing, swingAt, threads, trace, veil, type Ctx, type End, type Folds, type Material, type Shape } from "../paint";
import { field, paintInk, paintSweep, seam } from "../plate";

const TAU = 2 * Math.PI;

const FOLDS: Folds = [
  [0, 0.18, 0.11, 0.16, 0.09, 0.14], [0.035, 0.07, 0.03, 0.07, 0.02, 0.05], [0.15, -0.09, -0.11, -0.04, -0.09, -0.07],
  [0.15001, 0.09, 0.15, 0.11, 0.16, 0.09], [0.38, -0.13, -0.11, -0.09, -0.11, -0.12],
  [0.38001, 0.12, 0.09, 0.18, 0.09, 0.14], [0.62, -0.14, -0.12, -0.07, -0.12, -0.11],
  [0.62001, 0.09, 0.14, 0.11, 0.16, 0.09], [0.86, -0.14, -0.12, -0.11, -0.12, -0.14],
  [0.86001, 0.05, 0.11, 0.07, 0.11, 0.05], [1, -0.18, -0.16, -0.18, -0.14, -0.18],
];

const hang = (u: number, p: number) => p * (430 - 330 * u) - 60 - 50 * u + 46 * Math.sin(TAU * (u * 1.05 + p * 0.5 + 0.12)) * (1 - 0.3 * u);

/** The night behind a card, with the side's silk from the upper left and the other one's from the lower right. */
export function paintNight(ctx: Ctx, { one, two }: { one: Dye; two: Dye }) {
  ctx.fillStyle = veil("#050a20", 0.9);
  ctx.fillRect(0, 0, 1920, 1080);
  const both = [[flag(hang), one], [flag((u, p) => 1080 - hang(1 - u, p)), two]] as const;
  for (const [cloth, { silk: colour, trim }] of both) {
    ctx.save();
    ctx.shadowColor = veil("#030818", 0.8);
    ctx.shadowBlur = 60 * ctx.getTransform().a;
    silk(ctx, { cloth, folds: FOLDS, colour, light: [0, 0, 1920, 0], steps: 1, from: 0.4, to: 1 });
    ctx.restore();
    silk(ctx, { cloth, folds: FOLDS, colour, light: [0, 0, 1920, 0], steps: 110 });
    threads(ctx, cloth, [[0.15, 2.4], [0.38, 2.8], [0.62, 3], [0.86, 3.2], [1, 4]].map(([p, width]) => ({ p: p!, width: width!, colour: trim })));
  }
}

/** Where there is no photo: the side's silk, with its crest before it. */
export function paintPanel(ctx: Ctx, { shape, dye }: { shape: Shape; dye: Dye }) {
  const { y, h, left, right } = shape;
  const [x0, x1] = [left, right].map((e) => ("x" in e ? e.x : e.mid)) as [number, number];
  piece(ctx, shape, { face: [dye.silk, dye.silk, dye.silk], foot: shade(dye.silk, -0.3), rim: [0.95, 0.5, 0.3, 0.3] }, () => {
    const cloth = clothOf([[0, swing(x0 - 120, y - 2, h + 4, 170)], [1, swing(x1 + 60, y - 2, h + 4, 220)]]);
    silk(ctx, { cloth, folds: FOLDS, colour: dye.silk, light: [0, y + h, 0, y], steps: 90 });
    threads(ctx, cloth, [0.15, 0.38, 0.62, 0.86].map((p) => ({ p, width: 2.6, colour: dye.trim, part: 0.9 })));
  });
}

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

/** Between the photo and the plates. */
export const paintSeam = (ctx: Ctx, { y, h, cuts, lean }: Plan) => seam(ctx, { y, h }, cuts.photo, lean);

/** The head: the side's silk under the name, ink after it. The rest: the figure on ink, the facts on pearl. `rows`: how many of them stand in each. */
export function paintPlates(ctx: Ctx, { plan, zone, rows, ink, pearl, lamp, dye }: { plan: Plan; zone: number; rows: readonly number[]; ink: Material; pearl: Material; lamp: string; dye: Dye }) {
  const { y, h, head, body, cuts, lean } = plan;
  const [left, right] = [cutAt(plan, cuts.photo), cutAt(plan, cuts.end)];
  const top: Shape = { y, h: head, left, right, round: 2 };
  // All of it is one plate: these throw no shadow on the photo.
  ctx.clip(new Path2D(`${outline({ y, h, left, right: { x: 2000 }, round: 0.01 })}M0 0H1920V${y}H0ZM0 ${y + h}H1920V1080H0Z`));
  paintInk(ctx, { shape: top, ink, lamp });
  const x = cuts.photo + asideAt(plan, y + head / 2);
  paintSweep(ctx, { shape: top, ink, at: { x, y, h: head, zone: zone - x, reach: zone - x + 620 }, dye, steps: 110 });
  if (!body) return;
  const under: Shape = { y: y + head, h: body, left, right, round: 2 };
  if (!rows.length) return paintInk(ctx, { shape: under, ink, lamp });
  piece(ctx, under, pearl, () => {
    const from = cuts.facts ?? cuts.photo;
    if (cuts.facts) {
      field(ctx, { y: under.y, h: body, left: cutAt(plan, cuts.photo - 60), right: cutAt(plan, cuts.facts) }, ink, 0.2);
      seam(ctx, { y, h }, cuts.facts, lean);
    }
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = veil("#0b1233", 0.24);
    const high = body / rows.length;
    for (const [r, columns] of rows.entries()) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, under.y + r * high + 30, 1920, high - 60);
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
