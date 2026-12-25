"use client";

/** Numbers and words as they stand on every card and lower third. */

import { Fragment } from "react";
import type { Forms } from "../../parts";
import { Fit } from "../../shared";
import { Art } from "../draw";
import { Shine } from "../letters";
import css from "./parts.module.css";

/** The blade between runs and wickets, as high as the figures beside it. */
const Cut = () => (
  <Art box={[0, 0, 48, 82]} className={css.cut}>
    {(pen) => pen.blade(24, 1, 81, 5.4)}
  </Art>
);

/** A score, cut by the blade; both of a Test beside each other; any other figure as it is (`whole`: a bowler's "2-26" too). */
export function Figure({ value, whole = false }: { value: string; whole?: boolean }) {
  return value.split(" & ").map((part, i) => {
    const [, runs, wickets] = (!whole && /^(\d+)-(\d+)$/.exec(part)) || [];
    return (
      <Fragment key={i}>
        {i > 0 && <span className={css.and}>&amp;</span>}
        {runs ? (
          <>
            <Shine>{runs}</Shine>
            <Cut />
            <Shine>{wickets!}</Shine>
          </>
        ) : (
          <Shine>{part}</Shine>
        )}
      </Fragment>
    );
  });
}

/** "18.4 overs" as "18.4" and "overs"; words alone have no number. */
export const apart = (note: string): [number: string | null, words: string] => {
  const [, number, words] = /^([\d.]+) (.+)$/.exec(note) ?? [];
  return number ? [number, words!] : [null, note];
};

/** What the tick with its room is measured as. */
export const ROOM = "\u2003/\u2002";

/** Parts of a line, a small blade between two of them. */
export const Between = ({ parts }: { parts: readonly string[] }) =>
  parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <i className={css.tick} />}
      {part}
    </Fragment>
  ));

/** A line whose parts (" · ") the look sets apart itself. */
export function Ticked({ forms, max, min, className }: { forms: Forms; max: number; min: number; className?: string }) {
  const texts = [forms].flat().map((form) => form.split(" · "));
  return (
    <Fit forms={texts.map((parts) => parts.join(ROOM))} max={max} min={min} className={className}>
      {(form) => <Between parts={texts[form]!} />}
    </Fit>
  );
}
