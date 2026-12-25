"use client";

import { useState } from "react";
import type { TeamMark } from "../parts";
import { contrast, lchOf } from "../shared";
import { useImageFallback } from "../shared/use-image-fallback";
import { Painted } from "./canvas";
import { useAir, type Dye } from "./colours";
import css from "./medal.module.css";
import { Narrow } from "./narrow";
import { clothOf, fall, light, shade, shadow, silk, threads, veil, type Ctx, type Folds, type Line } from "./paint";

const WHITE = "#ffffff";

/** Brushed steel, all around the ring: light from above. */
const STEEL: ReadonlyArray<readonly [deg: number, colour: string]> = [
  [0, "#ffffff"], [38, "#dfe5ef"], [74, "#93a0b8"], [104, "#eef1f7"], [146, "#8c98b0"], [180, "#cdd5e2"],
  [216, "#7f8ba5"], [256, "#f1f4f9"], [292, "#9ca8be"], [326, "#eceff6"], [360, "#ffffff"],
];

const disc = (r: number, x = 0, y = 0) => {
  const path = new Path2D();
  path.arc(x, y, r, 0, 2 * Math.PI);
  return path;
};

/** A steel ring with its shadow, `r` around 0, 0; what it holds is painted into it. */
export function paintRing(ctx: Ctx, r: number, u = r / 58) {
  shadow(ctx, disc(r - u), 0.5, u);
  const steel = ctx.createConicGradient(-Math.PI / 2, 0, 0);
  for (const [deg, colour] of STEEL) steel.addColorStop(deg / 360, colour);
  ctx.fillStyle = steel;
  ctx.fill(disc(r));
  ctx.lineWidth = 1.1 * u;
  ctx.strokeStyle = veil(WHITE, 0.65);
  ctx.stroke(disc(r - 0.6 * u));
  ctx.fillStyle = fall(ctx, -r, 2 * r, [[0, "#5d6a86"], [0.6, "#c3ccdc"], [1, WHITE]]);
  ctx.fill(disc(r - 4.5 * u));
}

/** The side's cloth on a coin: from the lower left up, as behind the score. */
const COIN_FOLDS: Folds = [
  [0, 0.13, 0.16], [0.16, 0.02, 0.05], [0.3, -0.12, -0.04],
  [0.30001, 0.12, 0.1], [0.5, 0, 0.02], [0.65, -0.13, -0.06],
  [0.65001, 0.1, 0.12], [0.85, -0.04, 0], [1, -0.14, -0.12],
];

function coinSilk(ctx: Ctx, r: number, dye: Dye) {
  const at = (x: number) => (2 * x - 1) * r;
  const line = (k: number, up: number): Line => [
    at(-0.1), at(k + 0.16), at(0.25), at(k + 0.3), at(0.4), at(k - 0.02 - up), at(0.68), at(k - 0.06 - up),
    at(0.82), at(k - 0.075 - up), at(0.95), at(k - 0.02 - up), at(1.1), at(k + 0.06 - up),
  ];
  const cloth = clothOf([[0, line(0.72, 0.015)], [0.5, line(0.85, 0.015)], [1, line(1.1, 0)]]);
  silk(ctx, { cloth, folds: COIN_FOLDS, colour: dye.silk, light: [-r, 0, r, 0], steps: 60 });
  threads(ctx, cloth, [[0, 0.044, 1], [0.3, 0.03, 0.9], [0.65, 0.022, 0.8]].map(([p, width, part]) => ({ p: p!, width: width! * r, colour: dye.trim, part })));
}

/** The ball with its seam: white on a dark field, in the side's other colour on a light one. */
function paintCherry(ctx: Ctx, x: number, y: number, r: number, { silk: field, trim, on }: Dye) {
  const white = on === WHITE;
  const skin = white ? "#f1f4fa" : contrast(trim, field) > 2 ? trim : "#0b1233";
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = veil("#030818", 0.4);
  ctx.fill(disc(r * 1.04, 0, r * 0.18));
  ctx.rotate((28 * Math.PI) / 180);
  ctx.scale(r / 20, r / 20);
  ctx.fillStyle = light(ctx, -5.6, -8.8, 34, [[0, white ? WHITE : shade(skin, 0.2)], [0.5, skin], [1, white ? "#a3b0c8" : shade(skin, -0.16)]]);
  ctx.fill(disc(20));
  ctx.lineWidth = 2.1;
  ctx.setLineDash([3.2, 1.8]);
  ctx.strokeStyle = white ? shade(field, -0.1) : field;
  ctx.stroke(new Path2D("M-8-18.3C-2-8-2 8-8 18.3M0-20C6-8 6 8 0 20"));
  ctx.restore();
}

function paintMedal(ctx: Ctx, { r, dye, main, logo }: { r: number; dye: Dye; main: string; logo: boolean }) {
  const u = r / 58;
  ctx.translate(r, r);
  paintRing(ctx, r);
  // The side's own colour around its crest; around the coin, which is all in it, the one it is set off with.
  const rim = logo ? main : dye.trim;
  const [lit, dim] = logo ? [0.17, -0.16] : [0.12, -0.2];
  const ring = ctx.createLinearGradient(-r / 2, -r, r / 2, r);
  for (const [at, colour] of [[0, shade(rim, lit)], [logo ? 0.45 : 0.5, rim], [1, shade(rim, dim)]] as const) ring.addColorStop(at, colour);
  ctx.fillStyle = ring;
  ctx.fill(disc(r - 5.7 * u));
  const field = r - (logo ? 11 : 9.4) * u;
  ctx.fillStyle = shade(logo ? main : dye.silk, logo ? -0.26 : -0.3);
  ctx.fill(disc(field + 0.85 * u));
  if (logo) {
    ctx.fillStyle = light(ctx, 0, 0.24 * field, 1.24 * field, [[0, WHITE], [0.62, "#f6f8fc"], [1, "#c6d0e2"]]);
    ctx.fill(disc(field));
    return;
  }
  ctx.fillStyle = light(ctx, 0, -0.64 * field, 1.9 * field, [[0, shade(dye.silk, dye.on === WHITE ? 0.07 : 0.13)], [0.45, dye.silk], [1, shade(dye.silk, -0.15)]]);
  ctx.fill(disc(field));
  ctx.save();
  ctx.clip(disc(field));
  coinSilk(ctx, field, dye);
  ctx.fillStyle = light(ctx, 0, 0, field, [[0, veil("#030818", 0)], [0.86, veil("#030818", 0)], [1, veil("#030818", 0.42)]]);
  ctx.fill(disc(field));
  ctx.restore();
  paintCherry(ctx, 0, -29.5 * u, 7 * u, dye);
}

/**
 * A side as a medal: its crest on a white dish in a steel ring. Without a
 * logo the look strikes a coin of its own: the side's letters on its silk.
 */
export function Medal({ team, size }: { team: TeamMark; size: number }) {
  const air = useAir();
  const img = useImageFallback(team.logo);
  const [tall, setTall] = useState(false);
  const dye = air.side(team.no);
  // A nearly white ring would not be seen on steel.
  const main = lchOf(dye.silk).l > 0.9 ? dye.trim : dye.silk;
  const u = size / 116;
  // A shield is higher than wide: it stands in front of the ring. All else stays inside, as large as it can.
  const inset = tall ? 6 * u : 11 * u;
  return (
    // Its letters are those of the name beside it: in a small one they are no more than its stamp.
    <span aria-hidden="true" data-crest="" data-deco={size < 70 ? "" : undefined} className={css.medal} style={{ width: size, height: size }}>
      <Painted width={size} height={size} pad={Math.ceil(14 * u + 22)} paint={paintMedal} from={{ r: size / 2, dye, main, logo: img.show }} />
      {img.show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={team.logo!}
          alt=""
          onError={img.onError}
          onLoad={({ currentTarget: { naturalWidth: w, naturalHeight: h } }) => setTall(h > w * 1.1 && h < w * 1.5)}
          className={css.crest}
          data-round={tall ? undefined : ""}
          style={{ left: inset, top: inset, width: size - 2 * inset, height: size - 2 * inset, padding: tall ? 0 : 7 * u }}
        />
      ) : (
        <Narrow forms={team.code} size={36 * u} least={18 * u} wide={88} className={css.code} style={{ top: 35 * u, height: 41 * u, lineHeight: `${41 * u}px`, color: dye.on, textShadow: `0 ${1.6 * u}px 0 ${veil(dye.on === WHITE ? shade(dye.silk, -0.24) : WHITE, 0.45)}` }} />
      )}
    </span>
  );
}
