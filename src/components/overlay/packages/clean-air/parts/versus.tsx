"use client";

import { useRef } from "react";
import type { LookParts, VersusHalf } from "../../parts";
import { Painted } from "../canvas";
import { useAir, type Dye } from "../colours";
import { Medal, paintRing } from "../medal";
import { TeamName } from "../names";
import { Narrow } from "../narrow";
import { clothOf, piece, shade, silk, swing, threads, type Ctx, type Folds, type Material } from "../paint";
import { field, paintInk } from "../plate";
import { useReach } from "./sheet";
import css from "./versus.module.css";

const FOLDS: Folds = [
  [0, 0, 0], [0.2, -0.07, -0.02], [0.34, 0.03, 0.06], [0.34001, -0.12, -0.05], [0.5, 0, 0.05], [0.64, 0.1, 0.14],
  [0.64001, -0.15, -0.06], [0.82, 0, 0.04], [1, 0.12, 0.16],
];

/** Of the field at the foot, with what each has made. */
const FOOT = 122;

interface Ink {
  /** From edge to edge of the sheet. */
  from: number;
  to: number;
  height: number;
  middle: number;
  dyes: [Dye, Dye];
  /** What the foot of each is of; null: there is nothing to say of either. */
  feet: [Material, Material] | null;
}

/** Two silks that meet in the S, as in the opener: they are the whole sheet. */
function paintHalves(ctx: Ctx, { from, to, height: h, middle, dyes, feet }: Ink) {
  const lean = h * 0.3;
  for (const [i, dye] of dyes.entries()) {
    const out = i ? 1 : -1;
    const cut = { mid: middle + out * 5, lean };
    const mat: Material = { face: [shade(dye.silk, 0.04), dye.silk, shade(dye.silk, -0.1)], foot: shade(dye.silk, -0.32), rim: [0.9, 0.4, 0.2, 0.3] };
    piece(ctx, { y: 0, h, left: i ? cut : { x: from - 20 }, right: i ? { x: to + 20 } : cut, round: 3 }, mat, () => {
      const cloth = clothOf([[0, swing(middle + out * 172, -2, h + 4, lean * 0.7)], [1, swing(cut.mid, -2, h + 4, lean)]]);
      silk(ctx, { cloth, folds: FOLDS, colour: dye.silk, light: [0, h, 0, 0], steps: 60 });
      threads(ctx, cloth, [[0.34, 2, 0.8], [0.64, 2.6, 0.95]].map(([p, w, part]) => ({ p: p!, width: w!, colour: dye.trim, part })));
      if (feet) field(ctx, { y: h - FOOT, h: FOOT, left: { x: from - 20 }, right: { x: to + 20 } }, feet[i]!, 0.5);
    });
  }
}

const R = 54;

function paintBall(ctx: Ctx, { ink, lamp }: { ink: Material; lamp: string }) {
  ctx.translate(R, R);
  paintRing(ctx, R);
  ctx.beginPath();
  ctx.arc(0, 0, R - 6, 0, 2 * Math.PI);
  ctx.clip();
  paintInk(ctx, { shape: { y: -R, h: 2 * R, left: { x: -R }, right: { x: R } }, ink, lamp });
}

/** Both sides facing each other: the crest over the name, and at one height what each has made. Who won, or chose, has it on gold. */
export const Versus: LookParts["Versus"] = ({ left, right, middle: between = "v" }) => {
  const air = useAir();
  const box = useRef<HTMLDivElement>(null);
  const { width, before, after, head, foot } = useReach(box);
  const halves = [left, right] as const;
  const says = halves.some((h) => h.value || h.note);
  const height = says ? 424 : 320;
  // The sheet's end is cut by the S: the middle of what is seen of it is a little further right.
  const middle = Math.round(width / 2 + (after - before) / 4);
  const feet = halves.map((h) => air.material(h.strong ? "call" : "ink")) as [Material, Material];
  const dyes = halves.map((h) => air.side(h.team.no)) as [Dye, Dye];
  return (
    <div ref={box} className={css.versus} style={{ height, "--sheet-head": `${head}px`, "--sheet-foot": `${foot}px`, "--middle": width ? `${middle}px` : "50%" } as React.CSSProperties}>
      {width > 0 && <Painted x={-before} width={width + before + after} height={height} paint={paintHalves} from={{ from: -before, to: width + after, height, middle, dyes, feet: says ? feet : null }} className={css.silk} />}
      {halves.map((half, i) => (
        <Half key={i} half={half} on={dyes[i]!.on} says={says} />
      ))}
      <span className={css.middle}>
        <Painted width={2 * R} height={2 * R} pad={30} paint={paintBall} from={{ ink: air.material("ink"), lamp: air.lamp }} />
        <span>{between}</span>
      </span>
    </div>
  );
};

const Half = ({ half: { team, value, note, strong }, on, says }: { half: VersusHalf; on: string; says: boolean }) => (
  <div className={css.half} data-strong={strong ? "" : undefined}>
    <Medal team={team} size={176} />
    <span className={css.name} style={{ color: on }}>
      <TeamName name={team.name} code={team.code} size={50} align="center" />
    </span>
    {says && (
      <span className={css.foot} style={{ height: FOOT }}>
        {/* Words ("Batting first") are no figure. */}
        {value && <Narrow forms={value} size={/\d/.test(value) ? 88 : 54} least={34} wide={104} narrow={76} hug={/\d/.test(value) && note ? 330 : 500} className={css.value} />}
        {note && <Narrow forms={note} size={30} least={23} wide={94} narrow={76} hug={value ? 230 : 480} className={css.note} />}
      </span>
    )}
  </div>
);
