/**
 * A lower third is one plate with one outline: ink with the silk of whose it
 * is, under it pearl, the photo in its left end. Only seams divide it, each an
 * S as high as the plate.
 */

import type { Dye } from "../colours";
import { fall, outline, rim, shade, trace, swing, veil, type Ctx, type End, type Material, type Shape } from "../paint";
import { field, paintInk, paintSweep, seam } from "../plate";
import { pearlSilk } from "./card-paint";

/** How far the S of a plate leans that is `h` px high. */
export const leanOf = (h: number) => Math.round(h * 0.34);

/** Its outline: `x` where it begins, `w` where its upper right corner is. */
export const plateOf = (x: number, w: number, h: number): Shape => ({ y: 0, h, left: { x, round: 10 }, right: { mid: w - leanOf(h) / 2, lean: leanOf(h) }, round: 10 });

const cut = (mid: number, h: number): End => ({ mid, lean: leanOf(h), y: 0, h });

export interface ThirdInk {
  x: number;
  w: number;
  h: number;
  /** How high the ink is; under it all is pearl. */
  ink: number;
  /** Where the photo ends, in the middle of its seam; null: there is none. */
  photo: number | null;
  /** The silk under the name reaches so far. */
  zone: number;
  dye: Dye;
  /** `call`: what stands under the ink is what is needed. */
  mat: { ink: Material; pearl: Material; call: Material | null };
  lamp: string;
}

export function paintThird(ctx: Ctx, { x, w, h, ink, photo, zone, dye, mat, lamp }: ThirdInk) {
  const shape = plateOf(x, w, h);
  const from = photo === null ? x : photo;
  paintInk(ctx, { shape, ink: mat.ink, lamp });
  ctx.save();
  ctx.beginPath();
  ctx.rect(-60, -40, w + 160, ink + 40);
  ctx.clip();
  // The lean of the photo's seam is that of the whole plate: at the head it is further to the right.
  const at = photo === null ? x : photo + leanOf(h) * 0.24;
  paintSweep(ctx, { shape, ink: mat.ink, at: { x: at, y: 0, h: ink, zone: zone - (at - x), reach: zone - (at - x) + 460 }, dye, steps: 110 });
  ctx.restore();
  if (h > ink) {
    const path = new Path2D(outline(shape));
    ctx.save();
    ctx.clip(path);
    field(ctx, { y: ink, h: h - ink, left: { x: -60 }, right: { x: w + 60 } }, mat.call ?? mat.pearl, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-60, ink, w + 160, h);
    ctx.clip();
    ctx.translate(0, ink);
    if (!mat.call) {
      pearlSilk(ctx, w, h - ink);
      // As light as day at its head, in the shade at its foot.
      ctx.fillStyle = fall(ctx, 0, h - ink, [[0, veil("#ffffff", 0.55)], [0.3, veil("#ffffff", 0)], [0.7, veil("#8a97b8", 0)], [1, veil("#8a97b8", 0.3)]]);
      ctx.fillRect(-60, 0, w + 160, h);
    }
    ctx.fillStyle = veil("#030818", 0.5);
    ctx.fillRect(-60, 0, w + 160, 1.6);
    ctx.fillStyle = veil("#ffffff", mat.call ? 0.6 : 1);
    ctx.fillRect(-60, 1.6, w + 160, 1.4);
    ctx.restore();
    for (const i of mat.call ? [] : [0, 1, 2]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-60, ink + 3, w + 160, h);
      ctx.clip();
      ctx.beginPath();
      trace(ctx, swing(w - leanOf(h) / 2 - 9 - i * 7, 0, h, leanOf(h)));
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = veil(shade(dye.strip, 0.1), 0.55 - i * 0.16);
      ctx.stroke();
      ctx.restore();
    }
    rim(ctx, path, shape, { rim: [0, 0.1, 0.4, 0.6] });
    ctx.restore();
  }
  if (photo !== null) seam(ctx, shape, from, leanOf(h));
}

/** The photo's place in the plate. */
export const photoShape = (seamAt: number, h: number): Shape => ({ y: 0, h, left: { x: 0, round: 10 }, right: cut(seamAt - 1, h), round: 10 });

/** Over it: the plate's light on its edge, a little shade at its foot, its seam. */
export function paintPhoto(ctx: Ctx, { at, h }: { at: number; h: number }) {
  const shape = photoShape(at, h);
  const path = new Path2D(outline(shape));
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = fall(ctx, 0, h, [[0, veil("#ffffff", 0.16)], [0.2, veil("#ffffff", 0)], [0.62, veil("#030818", 0)], [1, veil("#030818", 0.6)]]);
  ctx.fillRect(0, 0, at + h, h);
  rim(ctx, new Path2D(outline({ ...shape, right: { x: at + 400 } })), shape, { rim: [0.9, 0.4, 0.2, 0.3] });
  ctx.restore();
  seam(ctx, { y: 0, h }, at, leanOf(h));
}

/** One line cut in two by the S: `at` is where. */
export function paintShare(ctx: Ctx, { w, h, at, one, two }: { w: number; h: number; at: number; one: string; two: string }) {
  const lean = h * 0.42;
  const halves: Array<[Shape, string]> = [
    [{ y: 0, h, left: { x: 0, round: 4 }, right: { mid: at - 2, lean }, round: 4 }, one],
    [{ y: 0, h, left: { mid: at + 2, lean }, right: { x: w, round: 4 }, round: 4 }, two],
  ];
  for (const [shape, colour] of halves) {
    const path = new Path2D(outline(shape));
    ctx.save();
    ctx.translate(0, 2);
    ctx.fillStyle = shade(colour, -0.2);
    ctx.fill(path);
    ctx.restore();
    ctx.save();
    ctx.clip(path);
    ctx.fillStyle = fall(ctx, 0, h, [[0, shade(colour, 0.08)], [0.5, colour], [1, shade(colour, -0.09)]]);
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fall(ctx, 0, h * 0.5, [[0, veil("#ffffff", 0.2)], [1, veil("#ffffff", 0.03)]]);
    ctx.fillRect(0, 0, w, h * 0.5);
    rim(ctx, path, shape, { rim: [0.8, 0.3, 0.12, 0.2] });
    ctx.restore();
  }
}
