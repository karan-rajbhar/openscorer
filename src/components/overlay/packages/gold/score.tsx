"use client";

/** The score, the line under it, and the blade that cuts both. */

import type { ReactNode } from "react";
import { LineFacts, nameForms, Numbers, type BarLine, type BarPlay } from "../shared";
import { Roll, Swap } from "./change";
import { g } from "./colours";
import { Art, lean, slab } from "./draw";
import css from "./gold.module.css";
import { At, Name, Squeeze } from "./letters";

/** The score; it answers when it changes. */
export const Total = ({ runs, wickets }: Pick<BarPlay, "runs" | "wickets">) => (
  <>
    <Roll value={String(runs)} />
    <Slash key={`${runs}-${wickets}`} />
    <Roll value={String(wickets)} />
  </>
);

/** Between runs and wickets; it catches the light when one of them changes. */
const Slash = () => (
  <span className={css.slash}>
    {["", css.glint].map((face) => (
      <Art key={face} box={[974, 949, 33, 52]} className={face} style={{ left: 0, top: 0 }}>
        {(pen) => (face ? <path d={slab(987.1, 994.1, 949, 1001, 975)} fill="#fff" /> : pen.blade(990.5, 949, 1001, 3.6))}
      </Art>
    ))}
  </span>
);

/** A finished innings: "156/5", cut in gold. */
export const Made = ({ score }: { score: string }) => <b>{score.split("-").flatMap((part, i) => (i ? [<i key={i}>/</i>, part] : [part]))}</b>;

/** Where the line stands: its height, its two ends, and where the blade passes. All cuts are named by where they pass `mid`. */
export interface StripPlace {
  mid: number;
  top: number;
  foot: number;
  from: number;
  to: number;
  /** Null: no blade. It begins at `edge`, over the score. */
  cut: number | null;
  edge: number;
}

/** The blade between runs and balls, from `y0` to `y1`; of it only what is between `from` and `to`. */
export const Blade = ({ x, mid, y0, y1, from = y0, to = y1 }: { x: number; mid: number; y0: number; y1: number; from?: number; to?: number }) => (
  <Art box={[x - 80, y0 - 10, 160, y1 - y0 + 20]} className={css.blade}>
    {(pen) => <g clipPath={pen.clip(`M${x - 80} ${from === y0 ? y0 - 2 : from}h160V${to === y1 ? y1 + 2 : to}h-160Z`)}>{pen.blade(x, y0, y1, 3.6, mid)}</g>}
  </Art>
);

export function Strip({ line, place }: { line: BarLine | null; place: StripPlace }) {
  return (
    <Swap id={line?.id ?? "none"} value={line} by="wipe">
      {(line) => line && <Said line={line} place={place} />}
    </Swap>
  );
}

/** What a chase needs stands on both sides of the blade; everything else is one line. */
function Said({ line, place }: { line: BarLine; place: StripPlace }): ReactNode {
  const { mid, top, foot, from, to, cut, edge } = place;
  const y = top + 31.5;
  // On their left the letters' heads come nearest to a cut, on their right their feet.
  const [x0, x1] = [lean(from, y - 24, mid) + 6, lean(to, y, mid) - 8];
  const [need, balls] = line.facts;
  if (line.strong && need && balls && cut !== null) {
    const [end, start] = [lean(cut, y, mid) - 10, lean(cut, y - 24, mid) + 10];
    return (
      <>
        <At x={x0} y={y} w={end - x0} className={css.need}>
          <Squeeze max={26} min={20}>
            {need.label} <b>{need.value}</b>
          </Squeeze>
        </At>
        <At x={start} y={y} w={x1 - start} className={css.need}>
          <Squeeze max={26} min={20}>
            <b>{balls.value}</b> {balls.value === "1" ? "ball" : balls.label}
          </Squeeze>
        </At>
        <Blade x={cut} mid={mid} y0={edge} y1={foot + 7} from={top + 1.4} />
      </>
    );
  }
  if (!line.text) {
    return (
      <div className={css.facts} style={{ left: x0, top, width: x1 - x0 }}>
        <LineFacts facts={line.facts} height={foot - top - 2} gap={18} max={30} min={21} labelClass={css.factLabel} valueClass={css.factValue} />
      </div>
    );
  }
  return (
    <At x={x0} y={line.strong ? y : y - 1.5} w={x1 - x0} className={line.strong ? css.need : css.sentence}>
      {line.strong ? (
        <Squeeze max={26} min={20}>
          <Numbers text={line.text[0]!} />
        </Squeeze>
      ) : (
        <Name forms={line.text} max={26} min={20} />
      )}
    </At>
  );
}

/** A wicket, for a moment, in the place of that line. */
export function Fallen({ name, runs, place: { mid, top, foot, from, to } }: { name: string | null; runs: number; place: StripPlace }) {
  const y = top + 30.5;
  const x = lean(from, y, mid) + 16;
  return (
    <>
      <Art box={[from - 60, top - 4, to - from + 120, foot - top + 8]}>{(pen) => <path d={slab(from, to, top, foot, mid)} fill={pen.down(top, foot, [[0, g("wicket-0")], [1, g("wicket-1")]])} />}</Art>
      <At x={x} y={y} w={lean(to, y - 22, mid) - 16 - x} className={css.fallen}>
        <b>Wicket</b>
        {name && <Name forms={nameForms(name)} max={26} min={20} />}
        {name && <b>{runs}</b>}
      </At>
    </>
  );
}
