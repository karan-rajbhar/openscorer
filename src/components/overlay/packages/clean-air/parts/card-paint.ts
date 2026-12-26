/**
 * The pieces of a card: both sides' silk blown into two corners of the
 * picture, an ink plate at the head with the silk of whose card it is, a
 * sheet of pearl, pearl and ink at the foot. One S, as high as the whole card,
 * ends them all.
 */

import type { Dye } from "../colours";
import { clothOf, fall, flag, light, outline, piece, rim, shade, shadow, silk, swing, threads, trace, veil, type Ctx, type End, type Folds, type Line, type Material, type Shape } from "../paint";
import { field, paintInk, paintSweep, seam } from "../plate";
import { paintBust } from "./figure-paint";

export const HEAD = 112;
export const FOOT = 104;
export const GAP = 10;
export const ROUND = 12;
/** Of the S inside of a head and a foot. */
export const LEAN = 40;

/** The S of a card: `mid` half way down, `lean` from its foot to its head. */
export interface Cut {
  mid: number;
  lean: number;
  high: number;
}

/** That S as a piece has it that begins `y` px under the card's top; `out`: beside it. */
export const cutAt = ({ mid, lean, high }: Cut, y: number, out = 0): End => ({ mid: mid + out, lean, y: -y, h: high });

const row = (h: number, right: End, left: End = { x: 0, round: ROUND }): Shape => ({ y: 0, h, left, right, round: ROUND });

// ---- the ground -----------------------------------------------------------------

export const HEM = 460;
const TAU = 2 * Math.PI;
const hem = flag((u, p) => p * (430 - 330 * u) - 60 - 50 * u + 46 * Math.sin(TAU * (u * 1.05 + p * 0.5 + 0.12)) * (1 - 0.3 * u));
const HEM_FOLDS: Folds = [
  [0, 0.18, 0.11, 0.16, 0.09, 0.14], [0.15, -0.09, -0.11, -0.04, -0.09, -0.07], [0.15001, 0.09, 0.15, 0.11, 0.16, 0.09], [0.27, 0, 0.02, 0.03, 0.04, 0],
  [0.38, -0.14, -0.11, -0.09, -0.11, -0.13], [0.38001, 0.13, 0.09, 0.18, 0.09, 0.14], [0.5, 0, -0.02, 0.04, 0, 0.02], [0.62, -0.14, -0.13, -0.07, -0.13, -0.11],
  [0.62001, 0.09, 0.14, 0.11, 0.16, 0.09], [0.74, -0.03, 0.02, 0, 0.03, -0.02], [0.86, -0.14, -0.13, -0.11, -0.13, -0.14], [0.86001, 0.05, 0.11, 0.07, 0.11, 0.05], [1, -0.18, -0.16, -0.18, -0.14, -0.18],
];

/** A side's silk in the upper left corner; `back`: in the lower right one. */
export function paintHem(ctx: Ctx, { dye, back }: { dye: Dye; back: boolean }) {
  if (back) {
    ctx.translate(1920, 1080);
    ctx.rotate(Math.PI);
  }
  silk(ctx, { cloth: hem, folds: HEM_FOLDS, colour: dye.silk, light: [0, 0, 1920, 0], steps: 150 });
  threads(ctx, hem, [[0.15, 2.4], [0.38, 2.8], [0.62, 3], [0.86, 3.2], [1, 4]].map(([p, width]) => ({ p: p!, width: width!, colour: dye.trim })));
}

// ---- head, sheet, foot -----------------------------------------------------------

/** Something else than ink from `x` on: what is needed in the lower half, a sponsor all the way down. */
export interface Patch {
  x: number;
  mat: Material;
}

export interface HeadInk {
  cut: Cut;
  ink: Material;
  lamp: string;
  dye: Dye;
  /** What stands on the silk ends here. */
  zone: number;
  need: Patch | null;
  sponsor: Patch | null;
}

const upright = (x: number, h: number): End => ({ mid: x, lean: LEAN, y: 0, h });
/** Past the piece's own end. */
const FAR: End = { x: 4000 };

export function paintHead(ctx: Ctx, { cut, ink, lamp, dye, zone, need, sponsor }: HeadInk) {
  const shape = row(HEAD, cutAt(cut, 0));
  paintInk(ctx, { shape, ink, lamp }, () => {
    if (need) {
      field(ctx, { y: HEAD / 2, h: HEAD / 2, left: upright(need.x, HEAD), right: FAR }, need.mat);
      seam(ctx, shape, need.x, LEAN);
    }
    if (sponsor) {
      field(ctx, { y: 0, h: HEAD, left: upright(sponsor.x, HEAD), right: FAR }, sponsor.mat, 0.9);
      seam(ctx, shape, sponsor.x, LEAN);
    }
  });
  paintSweep(ctx, { shape, ink, at: { x: 0, y: 0, h: HEAD, zone, reach: zone + 560 }, dye, steps: 120 });
}

/** White silk, large: folds hardly deeper than a breath. */
const PEARL: Folds = [
  [0, 0.022, 0.018], [0.17, 0.006, 0.01], [0.3, -0.014, 0], [0.30001, 0.02, 0.018], [0.48, 0.002, 0.008], [0.63, -0.022, -0.01],
  [0.63001, 0.01, 0.012], [0.82, -0.014, -0.006], [1, -0.045, -0.03],
];

/** The folds of a sheet from its lower left to its upper right. */
export function pearlSilk(ctx: Ctx, w: number, h: number) {
  const line = (a: number): Line => [-40, a * h + h * 0.34, w * 0.2, a * h + h * 0.42, w * 0.3, a * h + h * 0.06, w * 0.52, a * h, w * 0.72, a * h - h * 0.05, w * 0.86, a * h - h * 0.24, w + 160, a * h - h * 0.3];
  silk(ctx, { cloth: clothOf([[0, line(-0.5)], [0.5, line(0.34)], [1, line(1.4)]]), folds: PEARL, colour: "#eef2fa", light: [0, 0, w, 0], steps: 60 });
}

/** The air along an end that is cut: three fine lines in a side's colour. */
function breath(ctx: Ctx, { mid, lean, high }: Cut, y: number, dye: Dye) {
  for (const i of [0, 1, 2]) {
    ctx.beginPath();
    trace(ctx, swing(mid - 9 - i * 8, -y, high, lean));
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = veil(shade(dye.strip, 0.1), 0.55 - i * 0.16);
    ctx.stroke();
  }
}

/** The sheet of a card, `y` px under its top. */
export function paintSheet(ctx: Ctx, { cut, y, h, mat, dye }: { cut: Cut; y: number; h: number; mat: Material; dye: Dye }) {
  piece(ctx, row(h, cutAt(cut, y)), mat, () => {
    pearlSilk(ctx, cut.mid + cut.lean / 2, h);
    breath(ctx, cut, y, dye);
  });
}

export interface FootInk {
  cut: Cut;
  y: number;
  /** Where pearl ends and ink begins; 0: all of it is ink. */
  at: number;
  mat: Material;
  ink: Material;
  lamp: string;
  /** Whose silk carries their code there; null: nobody's. */
  dye: Dye | null;
  zone: number;
}

export function paintFoot(ctx: Ctx, { cut, y, at, mat, ink, lamp, dye, zone }: FootInk) {
  const end = upright(at - GAP / 2, FOOT);
  if (at > 0) {
    piece(ctx, row(FOOT, end), mat, () => pearlSilk(ctx, at, FOOT));
  }
  const shape = row(FOOT, cutAt(cut, y), at > 0 ? upright(at + GAP / 2, FOOT) : undefined);
  paintInk(ctx, { shape, ink, lamp });
  if (dye) paintSweep(ctx, { shape, ink, at: { x: at > 0 ? at + GAP / 2 : 0, y: 0, h: FOOT, zone, reach: zone + 420 }, dye, steps: 110 });
}

/** Only pearl: a card with facts and no figure. */
export function paintFacts(ctx: Ctx, { cut, y, mat, dye }: { cut: Cut; y: number; mat: Material; dye: Dye }) {
  piece(ctx, row(FOOT, cutAt(cut, y)), mat, () => {
    pearlSilk(ctx, cut.mid, FOOT);
    breath(ctx, cut, y, dye);
  });
}

// ---- who stands out ---------------------------------------------------------------

/** Silk that is drawn up from the lower left corner of a place to its upper right one. */
const DRAPE: Folds = [
  [0, 0.02, 0.05, 0.1], [0.14, -0.05, 0, 0.05], [0.24, -0.15, -0.1, -0.03], [0.24001, 0.05, 0.1, 0.16], [0.36, -0.02, 0.03, 0.08], [0.47, -0.13, -0.08, 0],
  [0.47001, 0.03, 0.09, 0.17], [0.58, -0.05, 0, 0.06], [0.68, -0.16, -0.11, -0.05], [0.68001, 0, 0.05, 0.1], [0.84, -0.09, -0.05, 0], [1, -0.18, -0.14, -0.1],
];
export function drape(ctx: Ctx, { x, y, w, h }: { x: number; y: number; w: number; h: number }, dye: Dye, steps = 110) {
  const line = (a: number, b: number): Line => [
    x - 40, y + a * h, x + w * 0.26, y + a * h - 0.04 * h, x + w * 0.4, y + (a * 0.55 + b * 0.45) * h, x + w * 0.6, y + (a * 0.3 + b * 0.7) * h,
    x + w * 0.76, y + (a * 0.1 + b * 0.9) * h, x + w * 0.9, y + b * h, x + w + 40, y + (b - 0.05) * h,
  ];
  const cloth = clothOf([[0, line(-0.4, -1)], [0.24, line(0.14, -0.42)], [0.47, line(0.44, -0.12)], [0.68, line(0.68, 0.16)], [1, line(1.5, 1.35)]]);
  silk(ctx, { cloth, folds: DRAPE, colour: dye.silk, light: [x, y + h, x + w, y], steps });
  threads(ctx, cloth, [[0.24, 1.8, 0.8], [0.47, 2.4, 1], [0.68, 2, 0.85]].map(([p, width, part]) => ({ p: p!, width: width!, colour: dye.trim, part })));
}

export interface TileInk {
  shape: Shape;
  dye: Dye;
  ink: Material;
}

/** Behind a photo: what it throws, and its side's colour until it is there. */
export function paintBack(ctx: Ctx, { shape, dye, ink }: TileInk) {
  const path = new Path2D(outline(shape));
  shadow(ctx, path, 0.5, 1.2);
  ctx.save();
  ctx.translate(0, 3);
  ctx.fillStyle = ink.foot;
  ctx.fill(path);
  ctx.restore();
  ctx.fillStyle = fall(ctx, shape.y, shape.h, [[0, shade(dye.silk, 0.06)], [1, shade(dye.silk, -0.2)]]);
  ctx.fill(path);
}

/** Over a photo: from `from` to `to` it melts into ink, where the name stands; light along its edge. */
export function paintFront(ctx: Ctx, { shape, ink, from, to }: Omit<TileInk, "dye"> & { from: number; to: number }) {
  const path = new Path2D(outline(shape));
  const { y, h } = shape;
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = fall(ctx, from, to - from, [[0, veil(ink.face[2], 0)], [0.3, veil(ink.face[2], 0.34)], [0.62, veil(ink.face[2], 0.78)], [1, veil(ink.face[2], 0.96)]]);
  ctx.fillRect(-100, from, 3000, h);
  ctx.fillStyle = fall(ctx, y, h * 0.2, [[0, veil("#ffffff", 0.18)], [1, veil("#ffffff", 0)]]);
  ctx.fill(path);
  rim(ctx, path, shape, { rim: [0.9, 0.4, 0.2, 0.3] });
  ctx.restore();
}

/** Somebody without a photo: their side's silk, the light on it from above. */
export function paintTile(ctx: Ctx, { shape, dye, ink }: TileInk) {
  const [left, right] = [shape.left, shape.right].map((e) => ("x" in e ? e.x : e.mid)) as [number, number];
  const { y, h } = shape;
  const face: Material["face"] = [shade(dye.silk, 0.04), dye.silk, shade(dye.silk, -0.1)];
  piece(ctx, shape, { face, foot: ink.foot, rim: [0.85, 0.35, 0.2, 0.3] }, () => {
    drape(ctx, { x: left - 60, y, w: right - left + 60, h }, dye);
    const size = Math.min(h * 1.04, (right - left) * 1.06);
    const x = left + (right - left) * 0.62;
    ctx.fillStyle = light(ctx, x - size * 0.1, h * 0.3, size * 0.62, [[0, veil("#ffffff", 0.3)], [0.5, veil("#ffffff", 0.12)], [1, veil("#ffffff", 0)]]);
    ctx.fillRect(left - 100, y, right - left + 200, h);
    paintBust(ctx, { x, y: h * 0.42, size, dye });
    // Letters stand at its foot.
    const deep = dye.on === "#ffffff" ? shade(dye.silk, -0.3) : shade(dye.silk, 0.1);
    ctx.fillStyle = fall(ctx, y + h * 0.42, h * 0.58, [[0, veil(deep, 0)], [0.4, veil(deep, 0.62)], [0.75, veil(deep, 0.86)], [1, veil(deep, 0.94)]]);
    ctx.fillRect(left - 100, y, right - left + 200, h);
  });
}

/** A sponsor's plate under those who stand out. */
export function paintPlace(ctx: Ctx, { cut, y, right, mat }: { cut: Cut; y: number; right: number; mat: Material }) {
  piece(ctx, { y: 0, h: FOOT, left: cutAt(cut, y, GAP), right: { x: right, round: ROUND }, round: ROUND }, mat, () => pearlSilk(ctx, right, FOOT));
}
