"use client";

/**
 * A side's crest: a shield with a gold rim on a dark ring. A logo comes as a
 * square of any ground, placed for the circle that the app cuts from it: the
 * field under it is white and it shows as that circle, so no corner of it is
 * ever seen. A side without one has the look's own: a wicket and a ball on its
 * colour, and a band in its second colour with its letters.
 */

import { memo, useState } from "react";
import { cn } from "~/lib/utils";
import type { TeamMark } from "../parts";
import { useImageFallback } from "../shared/use-image-fallback";
import { g, inkOf } from "./colours";
import { Art, slab, type Pen, type Stop } from "./draw";
import css from "./gold.module.css";

const SHIELD = "M120 6C150 22 190 32 226 34L226 128C226 188 184 232 120 268C56 232 14 188 14 128L14 34C50 32 90 22 120 6Z";
const INNER = "M120 22C148 36 182 45 212 47L212 128C212 180 175 220 120 252C65 220 28 180 28 128L28 47C58 45 92 36 120 22Z";
/** Where a logo lies on the field, eight units inside its edge; one that is much wider than high keeps clear of the sides. */
const LOGO = { x: 120, y: 131, size: 168, wide: 148 };

const RIM: Stop[] = [[0, g("metal-0")], [0.2, g("metal-2")], [0.42, g("metal-6")], [0.54, g("metal-1")], [0.72, g("metal-5")], [1, g("metal-7")]];

export const Crest = memo(function Crest({ team, size, className }: { team: TeamMark; size: number; className?: string }) {
  const logo = useImageFallback(team.logo);
  const [wide, setWide] = useState(false);
  // Its ring and its rim get thinner more slowly than the whole.
  const height = (size - 4.7) / 1.063;
  const unit = 262 / height;
  const gap = (1.2 + 0.021 * height) * unit;
  const out = gap + (1.15 + 0.0105 * height) * unit;
  const box = [14 - out, 6 - out, 212 + 2 * out, 262 + 2 * out] as const;
  const side = (wide ? LOGO.wide : LOGO.size) / unit;
  return (
    <span aria-hidden="true" data-deco="" className={cn(css.crest, className)} style={{ width: box[2] / unit, height: size }}>
      <Art box={box} className={css.crestArt} style={{ left: 0, top: 0, width: "100%", height: "100%" }}>
        {(pen) => (
          <>
            {size > 60 && <path d={SHIELD} stroke="#000" strokeWidth={2 * out} opacity={0.5} transform={`translate(0 ${5 * unit})`} filter={pen.soft(Math.round(4 * unit))} />}
            <path d={SHIELD} fill="none" stroke={pen.slant(RIM)} strokeWidth={2 * out} strokeLinejoin="round" />
            <path d={SHIELD} fill={g("gap")} stroke={g("gap")} strokeWidth={2 * gap} strokeLinejoin="round" />
            <path d={SHIELD} fill={rimOf(pen, team.no)} />
            {logo.show ? (
              <>
                <path d={INNER} fill="#fff" />
                <path d={INNER} fill="none" stroke="#000" strokeOpacity={0.25} strokeWidth={2.5} />
              </>
            ) : (
              emblem(pen, team.no, team.code)
            )}
          </>
        )}
      </Art>
      {logo.show && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={team.logo!}
          alt=""
          onLoad={({ currentTarget: it }) => setWide(it.naturalWidth > it.naturalHeight * 1.2)}
          onError={logo.onError}
          className={css.logo}
          style={{ left: (LOGO.x - box[0]) / unit - side / 2, top: (LOGO.y - box[1]) / unit - side / 2, width: side, height: side, clipPath: wide ? undefined : "circle(50%)" }}
        />
      )}
    </span>
  );
});

const rimOf = (pen: Pen, side: TeamMark["no"]) => {
  const ink = inkOf(side);
  return pen.slant([[0, ink("rim-0")], [0.25, ink("rim-1")], [0.42, ink("rim-2")], [0.55, ink("rim-3")], [0.75, ink("rim-4")], [1, ink("rim-5")]]);
};

/** Size and width of one to five letters on the band. */
const LETTERS = [[76, 100], [76, 100], [76, 84], [70, 70], [60, 62]] as const;

function emblem(pen: Pen, side: TeamMark["no"], code: string) {
  const ink = inkOf(side);
  const band = (out: number, y0: number, y1: number) => slab(5 - out, 235 + out, y0, y1);
  const letters = code.trim().toUpperCase().slice(0, 5);
  const [size, stretch] = LETTERS[Math.max(0, letters.length - 1)]!;
  return (
    <>
      <path d={INNER} fill={pen.down(22, 252, [[0, ink("field-0")], [0.48, ink("field-1")], [1, ink("field-2")]])} />
      <g clipPath={pen.clip(INNER)}>
        <path d={INNER} fill={pen.lines(9, 1.6, 0.1, "#fff")} />
        <path d="M120 0H240V280H120Z" opacity={0.15} />
        <path d="M28 0H214L97.4 250H28Z" fill="#fff" opacity={0.07} />
        <g fill={ink("wicket")} opacity={0.92}>
          <path d="M91 84H101V260H91ZM115 84H125V274H115ZM139 84H149V260H139Z" />
          <path d="M89 76H118V82.4H89ZM122 76H151V82.4H122Z" />
        </g>
        <circle cx={120} cy={51} r={16.5} opacity={0.25} />
        <circle cx={120} cy={50} r={15.5} fill={rimOf(pen, side)} />
        <path d="M110 39.5Q117.5 50 110 60.5M130 39.5Q122.5 50 130 60.5" fill="none" stroke={g("ink")} strokeOpacity={0.75} strokeWidth={2.4} strokeDasharray="3 2.4" />
      </g>
      <path d={INNER} fill="none" stroke="#000" strokeOpacity={0.4} strokeWidth={2.5} />
      <path d={band(0, 116, 190)} opacity={0.45} filter={pen.soft(4)} />
      <path d={band(11.5, 107, 181)} fill={pen.slant(RIM)} />
      <path d={band(6.5, 106.5, 181.5)} fill={g("gap")} />
      <path d={band(0, 107, 181)} fill={pen.down(107, 181, [[0, ink("band-0")], [0.42, ink("band-1")], [1, ink("band-2")]])} />
      <path d={slab(5, 235, 107, 110, 144)} fill="#fff" opacity={0.8} />
      <path d={slab(5, 235, 177.5, 181, 144)} opacity={0.3} />
      <text x={120} y={144 + size * 0.343} textAnchor="middle" fill={ink("letters")} style={{ fontSize: size, fontStretch: `${stretch}%`, fontWeight: 800 }}>
        {letters}
      </text>
    </>
  );
}
