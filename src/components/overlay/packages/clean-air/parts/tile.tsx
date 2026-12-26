"use client";

import type { SideNo, StarMark } from "../../parts";
import { nameForms } from "../../shared";
import { useImageFallback } from "../../shared/use-image-fallback";
import { Painted } from "../canvas";
import { useAir } from "../colours";
import { Narrow } from "../narrow";
import { outline, swingAt, type Shape } from "../paint";
import { Portrait } from "./bits";
import { cutAt, GAP, paintBack, paintFront, paintTile, ROUND, type Cut } from "./card-paint";
import css from "./tile.module.css";

/** Who stands out, beside the sheet: their photo, or their side's silk. The card's own S cuts it. */
export function Tile({ star, cut, y, h, right, single, no, side }: { star: StarMark; cut: Cut; y: number; h: number; right: number; single: boolean; no: number; side: SideNo | null }) {
  const air = useAir();
  const { show, onError } = useImageFallback(star.person.photo);
  const dye = air.side(side);
  const x = Math.floor(swingAt(cut.mid, cut.lean, (y + h) / cut.high)) + GAP;
  const w = right - x;
  /** Where the S is `at` px under the tile's top. */
  const edge = (at: number) => swingAt(cut.mid, cut.lean, (y + at) / cut.high) + GAP - x;
  const shape: Shape = { y: 0, h, left: cutAt({ ...cut, mid: cut.mid - x }, y, GAP), right: { x: w, round: ROUND }, round: ROUND };
  // A square: more of it than its middle circle need not be seen.
  const photo = Math.min(h, Math.round(w * 1.06));
  const words = single ? 168 : 124;
  const ink = air.material("ink");
  const left = Math.round(edge(h - words * 0.7)) + 28;
  return (
    <figure className={css.tile} style={{ left: x, top: y, width: w, height: h, "--no": no } as React.CSSProperties}>
      <Painted width={w} height={h} pad={30} paint={show ? paintBack : paintTile} from={{ shape, dye, ink }} />
      {show && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={star.person.photo!} alt="" onError={onError} className={css.photo} style={{ width: w, height: photo, clipPath: `path("${outline(shape)}")` }} />
          <Painted width={w} height={h} pad={4} paint={paintFront} from={{ shape, ink, from: Math.max(0, Math.min(photo, h) - words - 60), to: Math.min(photo - 4, h - words * 0.45) }} />
        </>
      )}
      <figcaption className={css.words} data-single={single ? "" : undefined} style={{ left, width: w - left - 22, color: show ? "var(--air-ink-on)" : dye.on, "--soft": show ? "var(--air-ink-soft)" : dye.on } as React.CSSProperties} data-light={!show && dye.on !== "#ffffff" ? "" : undefined}>
        {star.label && <Narrow forms={star.label} size={24} least={22} wide={96} narrow={75} className={css.label} />}
        <Narrow forms={nameForms(star.person.name)} size={single ? 40 : 36} least={23} wide={96} narrow={75} className={css.name} />
        <span className={css.made}>
          <b>{star.value}</b>
          {star.note && <span>{star.note}</span>}
        </span>
      </figcaption>
    </figure>
  );
}

/** The same on one line, where the card has no room beside its sheet. */
export function StarLine({ star }: { star: StarMark }) {
  return (
    <div className={css.line}>
      <Portrait person={star.person} width={86} height={86} />
      <span className={css.who}>
        {star.label && <span className={css.label}>{star.label}</span>}
        <Narrow forms={nameForms(star.person.name)} size={38} least={28} wide={96} narrow={77} hug={560} className={css.name} />
      </span>
      <span className={css.made}>
        <b>{star.value}</b>
        {star.note && <span>{star.note}</span>}
      </span>
    </div>
  );
}
