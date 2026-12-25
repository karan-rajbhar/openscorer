/**
 * The score bar's pieces: a pearl wing on both sides with folds of the
 * side's silk coming out from under its medal, and the ink plate with the
 * score between them. The bar is the same from both ends (turned by half a
 * turn), so that every S leans the same way.
 */

import type { Dye } from "./colours";
import { clothOf, fall, piece, shade, silk, swing, threads, trace, veil, type Ctx, type Folds, type Line, type Material, type Shape } from "./paint";
import { field, paintAir, paintInk, seam } from "./plate";

export const HEIGHT = 88;
const LEAN = 32;
const cut = (mid: number) => ({ mid, lean: LEAN, y: 0, h: HEIGHT });

/** Where the fields of the plate end: the code, the score, the overs over what is needed, the other code. */
export const PLATE = { left: 558, right: 1362, zone: 98, score: 926 } as const;
const WING: Shape = { y: 4, h: 80, left: { x: 116, round: 3 }, right: cut(549) };
export const PLATE_SHAPE: Shape = { y: 0, h: HEIGHT, left: cut(PLATE.left), right: cut(PLATE.right) };

/** Of one side; the other has the same turned round. */
export const wingShape = (back: boolean): Shape => (back ? { y: 4, h: 80, left: cut(1371), right: { x: 1804, round: 3 } } : WING);

const turn = (ctx: Ctx) => {
  ctx.translate(1920, HEIGHT);
  ctx.rotate(Math.PI);
};

/** White silk: broad folds, hardly deeper than a breath. */
const PEARL: Folds = [
  [0, 0.03, 0.02], [0.16, -0.01, 0], [0.34, -0.055, -0.03], [0.34001, 0.03, 0.02], [0.5, -0.01, 0],
  [0.68, -0.06, -0.04], [0.68001, 0.035, 0.02], [0.85, -0.02, -0.01], [1, -0.07, -0.05],
];
const pearl = (() => {
  const line = (a: number, b: number, c: number): Line => [100, a, 200, a + 6, 250, b, 360, b, 460, b, 520, c, 620, c];
  return clothOf([[0, line(-30, -24, -40)], [0.5, line(34, 22, -6)], [1, line(120, 96, 92)]]);
})();

/** What comes out from under the medal: down to the foot of the wing, out along it. */
const RIBBON: Folds = [
  [0, 0.16, 0.2, 0.24], [0.12, 0.04, 0.08, 0.12], [0.33, -0.12, -0.06, 0], [0.33001, 0.12, 0.16, 0.2],
  [0.5, 0, 0.04, 0.08], [0.66, -0.14, -0.08, 0], [0.66001, 0.1, 0.12, 0.16], [0.86, -0.06, 0, 0.04], [1, -0.16, -0.1, 0],
];
const ribbon = clothOf(
  [[0, 34, 78.5, 81], [0.34, 48, 80.5, 82.2], [0.67, 62, 82.6, 83.4], [1, 88, 87, 86]].map(([p, a, b, c]) => [p!, [112, a!, 186, a!, 168, b!, 246, b!, 340, b!, 460, c!, 600, c!]] as const),
);

export function paintWing(ctx: Ctx, { back, mat, dye }: { back: boolean; mat: Material; dye: Dye }) {
  piece(ctx, wingShape(back), mat, () => {
    ctx.save();
    if (back) turn(ctx);
    silk(ctx, { cloth: pearl, folds: PEARL, colour: "#eef2fa", light: [116, 0, 560, 0], steps: 44 });
    // The air along the cut.
    for (const i of [0, 1, 2]) {
      ctx.beginPath();
      trace(ctx, swing(549 - 8 - i * 7, 0, HEIGHT, LEAN));
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = veil(shade(dye.strip, 0.1), 0.6 - i * 0.18);
      ctx.stroke();
    }
    silk(ctx, { cloth: ribbon, folds: RIBBON, colour: dye.strip, light: [150, 0, 520, 0], steps: 36 });
    threads(ctx, ribbon, [0, 0.33, 0.66].map((p, i) => ({ p, width: 1.4 - i * 0.2, colour: dye.trim, part: 0.9 - i * 0.15 })));
    ctx.restore();
  });
}

/** Who is on strike, who bowls: a strip of the side's own cloth, `x` where it comes out from under the medal. Painted once for a row of `h`, moved to the other. `back`: it comes from the right. */
export function paintStrip(ctx: Ctx, { x, y, h, back, dye }: { x: number; y: number; h: number; back: boolean; dye: Dye }) {
  const { strip } = dye;
  ctx.translate(x, back ? y + h : y);
  if (back) ctx.scale(-1, -1);
  ctx.fillStyle = fall(ctx, 0, h, [[0, shade(strip, 0.05)], [0.5, strip], [1, shade(strip, -0.07)]]);
  ctx.fillRect(0, 0, 600, h);
  // Its folds, where it comes from under the medal, and one far out.
  const cloth = clothOf([[0, swing(8, -2, h + 4, 36)], [1, swing(back ? 82 : 106, -2, h + 4, 54)]]);
  silk(ctx, { cloth, folds: [[0, 0.06, -0.04], [0.3, -0.1, -0.16], [0.3001, 0.12, 0.05], [0.62, -0.08, -0.13], [0.6201, 0.1, 0.02], [1, 0.07, -0.07]], colour: strip, light: [0, 0, 0, h], steps: 30 });
  threads(ctx, cloth, [0.3, 0.62].map((p, i) => ({ p, width: 1.3, colour: dye.trim, part: 0.85 - i * 0.25 })));
  const sheen = ctx.createLinearGradient(120, 0, 460, 0);
  sheen.addColorStop(0, veil("#ffffff", 0));
  sheen.addColorStop(0.5, veil("#ffffff", 0.11));
  sheen.addColorStop(1, veil("#ffffff", 0));
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 600, h * 0.48);
  ctx.fillStyle = veil("#ffffff", 0.75);
  ctx.fillRect(0, 0, 600, 1.4);
  ctx.fillStyle = veil("#030818", 0.4);
  ctx.fillRect(0, h - 1.4, 600, 1.4);
}

const CODE = { y: 0, h: HEIGHT, zone: PLATE.zone, reach: 560 };
export const SWEEPS = [{ ...CODE, x: PLATE.left }, { ...CODE, x: PLATE.right, reach: 420 }] as const;

/** `whole`: there is no score, all of it is one field. */
export function paintPlate(ctx: Ctx, { ink, lamp, whole, one, two }: { ink: Material; lamp: string; whole: boolean; one: Dye; two: Dye }) {
  paintInk(ctx, { shape: PLATE_SHAPE, ink, lamp }, () => {
    paintAir(ctx, { ...SWEEPS[0], dye: one }, { ...SWEEPS[1], dye: two });
    if (!whole) seam(ctx, PLATE_SHAPE, PLATE.score, LEAN);
  });
}

/** The lower half of the plate in another material: from the score, or all the way from the left silk to the right one. */
export function paintField(ctx: Ctx, { mat, whole }: { mat: Material; whole: boolean }) {
  field(ctx, { y: HEIGHT / 2, h: HEIGHT / 2, left: whole ? { x: 600 } : cut(PLATE.score), right: { x: 1400 } }, mat);
  // It lies in the plate: on its foot and under the light of its edge.
  ctx.fillStyle = veil("#ffffff", 0.25);
  ctx.fillRect(600, HEIGHT - 1.4, 700, 1.4);
}

/** A breath of light, as wide as the S leans twice. */
export function paintGust(ctx: Ctx) {
  for (let i = 0; i < 40; i++) {
    ctx.beginPath();
    trace(ctx, swing(50 + i * 4, 0, HEIGHT, LEAN));
    ctx.lineWidth = 5;
    ctx.strokeStyle = veil("#ffffff", 0.3 * Math.sin((i / 39) * Math.PI) ** 2);
    ctx.stroke();
  }
}

/** What stands out over the bar: a piece of the plate behind it, both its ends cut. */
export const TAB = { width: 168, height: 44 } as const;

export function paintTab(ctx: Ctx, { mat }: { mat: Material }) {
  const end = { lean: 16, y: 0, h: TAB.height };
  piece(ctx, { y: 0, h: TAB.height, left: { mid: 10, ...end }, right: { mid: TAB.width - 10, ...end }, round: 5 }, mat);
}
