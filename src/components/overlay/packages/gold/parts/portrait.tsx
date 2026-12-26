"use client";

/** A person: their photo between two cuts, or a figure against the light in their side's colour. */

import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { PersonMark } from "../../parts";
import { AvatarSlot } from "../../shared";
import { inkOf } from "../colours";
import { Art, LEAN } from "../draw";
import css from "./parts.module.css";

const FIGURE = "M40 600C44 500 96 458 206 432L240 416L246 370C228 352 216 326 214 296L200 236C180 236 182 220 196 212C188 90 412 90 404 212C418 220 420 236 400 236L386 296C384 326 372 352 354 370L360 416L394 432C504 458 556 500 560 600Z";

const Someone = ({ side }: Pick<PersonMark, "side">) => {
  const ink = inkOf(side);
  return (
    <Art box={[0, 0, 600, 600]} className={css.someone}>
      {(pen) => (
        <>
          <path d="M0 0H600V600H0Z" fill={pen.down(0, 600, [[0, ink("enamel-0")], [0.5, ink("enamel-1")], [1, ink("enamel-2")]])} />
          <path d="M0 0H600V600H0Z" fill={pen.round(300, 250, 330, [[0, "#fff", 0.55], [0.55, "#fff", 0.14], [1, "#fff", 0]])} />
          <path d="M0 0H600V600H0Z" fill={pen.lines(22, 3, 0.09, "#fff")} />
          <path d={FIGURE} fill={pen.down(130, 600, [[0, "#18204a"], [1, "#04061a"]])} />
          <path d={FIGURE} fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={4} />
        </>
      )}
    </Art>
  );
};

/** What the place is filled with. The app cuts a circle from a photo, so its middle is what counts. */
export const Face = ({ person }: { person: PersonMark }) => <AvatarSlot url={person.photo} name={person.name} className={css.face} imgClassName={css.photo} fallback={<Someone side={person.side} />} />;

/** A sheet with two corners taken off by the cut; a low one leans as a whole. */
export function sheetOf(height: number): string {
  const cut = height < 100 ? height : Math.round(height * 0.3);
  const lean = Math.round(cut * LEAN);
  return `polygon(${lean}px 0, 100% 0, 100% calc(100% - ${cut}px), calc(100% - ${lean}px) 100%, 0 100%, 0 ${cut}px)`;
}

export function Portrait({ person, width, height }: { person: PersonMark; width: number; height: number }) {
  const shape = sheetOf(height);
  return (
    <span className={css.portrait} style={{ width, height }}>
      <span className={css.rim} style={{ clipPath: shape }} />
      <span className={css.inside} style={{ clipPath: shape }}>
        <Face person={person} />
      </span>
    </span>
  );
}

/** The same between two cuts, as wide and high as its place, which leans with it (`css.lean`). What stands on it (`children`) stands upright. */
export const Blade = ({ person, className, children }: { person: PersonMark; className?: string; children?: ReactNode }) => (
  <span className={cn(css.blade, className)}>
    <span className={css.window}>
      <Face person={person} />
      <span className={css.shade} />
    </span>
    {children}
  </span>
);
