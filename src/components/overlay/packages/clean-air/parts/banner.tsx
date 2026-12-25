"use client";

import { useRef } from "react";
import type { LookParts } from "../../parts";
import { Painted } from "../canvas";
import { useAir, type Dye } from "../colours";
import { Medal } from "../medal";
import { TeamName } from "../names";
import { Narrow } from "../narrow";
import type { Ctx, Material } from "../paint";
import { field, seam } from "../plate";
import css from "./banner.module.css";
import { useBox, useReach } from "./sheet";
import { onStrip, paintEnamel } from "./table";

const H = 68;
const LEAN = 24;

/** `cut`: where the figure's field begins, from the strip's own start. */
function paintBanner(ctx: Ctx, { cut, ink, ...strip }: { x: number; w: number; left: boolean; right: boolean; dye: Dye; ink: Material; cut: number | null }) {
  paintEnamel(ctx, { ...strip, h: H });
  if (cut === null) return;
  field(ctx, { y: 0, h: H, left: { mid: cut, lean: LEAN }, right: { x: strip.w + 40 } }, ink, 0.2);
  seam(ctx, { y: 0, h: H }, cut, LEAN);
}

/** A strong line in a card, to the edges of its sheet on the side's own colour; what it comes to stands on ink at its end. */
export const Banner: LookParts["Banner"] = ({ side = null, text, crest, figure }) => {
  const air = useAir();
  const [box, end] = [useRef<HTMLDivElement>(null), useRef<HTMLSpanElement>(null)];
  const { width, left, right, before, after, foot } = useReach(box);
  const { w: over } = useBox(end);
  const w = Math.ceil(width + before + after);
  return (
    <div ref={box} className={css.banner} data-alone={crest || figure ? undefined : ""} style={{ height: H, "--sheet-foot": `${foot}px`, ...onStrip(side) } as React.CSSProperties}>
      {width > 0 && <Painted x={-before} width={w} height={H} paint={paintBanner} from={{ x: -before, w, left, right, dye: air.side(side), ink: air.material("ink"), cut: figure ? before + width - over : null }} className={css.strip} />}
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
