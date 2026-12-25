"use client";

import type { LookParts } from "../../parts";
import { Painted } from "../canvas";
import { useMoves } from "../change";
import { useAir } from "../colours";
import { Medal } from "../medal";
import { TeamName } from "../names";
import { Narrow } from "../narrow";
import { piece, shade, type Ctx, type Material } from "../paint";
import { field, seam } from "../plate";
import css from "./banner.module.css";
import { useMeasured } from "./measured";

const H = 68;
const LEAN = 24;

interface Ink {
  width: number;
  /** Where the figure's field begins. */
  cut: number | null;
  /** Nothing but its text: cut at both ends. */
  alone: boolean;
  mat: Material;
  ink: Material;
}

function paintBanner(ctx: Ctx, { width, cut, alone, mat, ink }: Ink) {
  const end = { mid: width - LEAN / 2, lean: LEAN };
  piece(ctx, { y: 0, h: H, left: alone ? { mid: LEAN / 2, lean: LEAN } : { x: 0 }, right: end, round: 2 }, mat, () => {
    if (!cut) return;
    field(ctx, { y: 0, h: H, left: { mid: cut, lean: LEAN }, right: { x: width + 40 } }, ink, 0.2);
    seam(ctx, { y: 0, h: H }, cut, LEAN);
  });
}

/** A strong line in a card, on the side's own colour; what it comes to stands on ink at its end. */
export const Banner: LookParts["Banner"] = ({ side = null, text, crest, figure }) => {
  const air = useAir();
  const moves = useMoves();
  const [box, { width }] = useMeasured<HTMLDivElement>();
  const [end, { width: over }] = useMeasured<HTMLSpanElement>();
  const alone = !crest && !figure;
  const { strip } = air.side(side);
  const mat: Material = side ? { face: [shade(strip, 0.06), strip, shade(strip, -0.08)], foot: shade(strip, -0.3), rim: [0.9, 0.3, 0.15, 0.3] } : air.material("ink");
  return (
    <div ref={box} className={css.banner} data-still={moves ? undefined : ""} data-alone={alone ? "" : undefined} style={{ height: H, color: side ? `var(--air-side${side}-strip-on)` : "var(--air-ink-on)" }}>
      {width > 0 && <Painted width={width} height={H} pad={36} paint={paintBanner} from={{ width, cut: figure ? width - over : null, alone, mat, ink: air.material("ink") }} />}
      {crest && (
        <span className={css.crest}>
          <Medal team={crest} size={76} />
        </span>
      )}
      {crest && crest.name.length > 28 ? <TeamName name={crest.name} code={crest.code} size={38} /> : <Narrow forms={text} size={38} least={26} wide={98} narrow={76} className={css.text} style={{ textTransform: crest ? "uppercase" : undefined }} />}
      {figure && (
        <span ref={end} className={css.end}>
          <b>{figure.value}</b>
          {figure.note && <span>{figure.note}</span>}
        </span>
      )}
    </div>
  );
};
