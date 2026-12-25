/** Somebody whose photo nobody has: in a cap, against the light, all in their side's colours. */

import type { Dye } from "../colours";
import { paintRing } from "../medal";
import { fall, light, shade, veil, type Ctx } from "../paint";

const disc = (r: number) => {
  const path = new Path2D();
  path.arc(0, 0, r, 0, 2 * Math.PI);
  return path;
};

/** Shoulders, head and cap; the middle of the face is 0, 0, all of it 230 wide. */
const SHOULDERS = "M-116 170C-114 104-84 80-44 66C-28 60-25 52-25 34H25C25 52 28 60 44 66C84 80 114 104 116 170Z";
const FACE = "M-37-22C-39 20-22 45 0 45C22 45 39 20 37-22C20-34-20-34-37-22Z";
const CAP = "M-43-14C-51-60-28-82 1-82C30-82 50-60 44-15C27-26-27-26-43-14Z";
const PEAK = "M-43-15C-22-31 32-32 66-8C70-4 66 0 60-2C22-14-16-12-43-10Z";

export function paintBust(ctx: Ctx, { x, y, size, dye }: { x: number; y: number; size: number; dye: Dye }) {
  const k = size / 230;
  const tone = (d: number) => shade(dye.silk, d);
  const across = (a: number, b: number) => {
    const g = ctx.createLinearGradient(-70, -90, 80, 110);
    g.addColorStop(0, tone(a));
    g.addColorStop(1, tone(b));
    return g;
  };
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  // The light stands behind them, to the left: it runs along that side of all they are made of.
  const part = (d: string, a: number, b: number, lit: number) => {
    const path = new Path2D(d);
    ctx.fillStyle = across(a, b);
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    for (const [width, strength] of [[14, 0.12], [5, 0.42]] as const) {
      ctx.save();
      ctx.translate(width * 0.42, width * 0.24);
      ctx.lineWidth = width;
      ctx.strokeStyle = veil("#ffffff", strength * lit);
      // Only what falls outside of the part moved to the right: its left edge.
      ctx.stroke(path);
      ctx.restore();
      ctx.save();
      ctx.translate(width * 0.92, width * 0.5);
      ctx.fillStyle = across(a, b);
      ctx.fill(path);
      ctx.restore();
    }
    ctx.restore();
  };
  part(SHOULDERS, -0.17, -0.32, 0.9);
  part(FACE, -0.22, -0.3, 0.75);
  part(CAP, -0.12, -0.27, 1);
  part(PEAK, -0.25, -0.34, 0.9);
  ctx.restore();
}

/** The ring around a photo, as it is around a crest; `figure`: there is none. */
export function paintFrame(ctx: Ctx, { r, dye, figure }: { r: number; dye: Dye; figure: boolean }) {
  const u = r / 58;
  const field = r - (r < 35 ? 9 : 11) * u;
  ctx.translate(r, r);
  paintRing(ctx, r);
  ctx.fillStyle = fall(ctx, -r, 2 * r, [[0, shade(dye.silk, 0.1)], [0.5, dye.silk], [1, shade(dye.silk, -0.16)]]);
  ctx.fill(disc(r - 5.7 * u));
  ctx.fillStyle = shade(dye.silk, -0.28);
  ctx.fill(disc(field + 0.85 * u));
  if (!figure) return;
  ctx.save();
  ctx.clip(disc(field));
  ctx.fillStyle = light(ctx, -0.16 * field, -0.4 * field, 1.7 * field, [[0, shade(dye.silk, 0.24)], [0.45, shade(dye.silk, 0.06)], [1, shade(dye.silk, -0.12)]]);
  ctx.fill(disc(field));
  paintBust(ctx, { x: 0, y: field * 0.02, size: field * 1.86, dye });
  ctx.fillStyle = light(ctx, 0, 0, field, [[0, veil("#030818", 0)], [0.8, veil("#030818", 0)], [1, veil("#030818", 0.36)]]);
  ctx.fill(disc(field));
  ctx.restore();
}
