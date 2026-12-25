"use client";

import { useState, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { surnameOf } from "~/lib/surname";
import type { Forms, SideNo } from "../parts";
import { ballText, LineFacts, nameForms, Numbers, trayOf, type Bar, type BarLine, type BatterNow, type BowlerNow, type LastOut, type OverBall } from "../shared";
import type { MaterialName } from "./colours";
import { Narrow } from "./narrow";
import css from "./said.module.css";

/**
 * What the score says, the same along the whole edge of the picture and in
 * its corner: who bats, who bowls, the balls of the over, the line under the
 * score.
 */

export interface ScoreProps {
  bar: Bar;
  out: JustOut | null;
  /** Who bats next, who has won: all in their colour. Null: both. */
  first: SideNo | null;
}

/** Who has just gone out: the bar says so for a moment. */
export type JustOut = Partial<LastOut> & { no: number };

// ---- people ----------------------------------------------------------------------

/** Who bats: the name, the runs and the balls. `size`: of the letters. */
export function Batter({ batter, size, digits }: { batter: BatterNow | null; size: number; digits: number }) {
  if (!batter) return <span className={css.quiet}>Next batter</span>;
  return (
    <span className={cn(css.person, batter.striker && css.now)} style={{ fontSize: size }}>
      {batter.striker && <Bat />}
      <Narrow forms={nameForms(batter.name)} size={size} least={size * 0.86} className={css.name} />
      <b className={css.runs}>{batter.runs}</b>
      <span className={css.balls} style={{ width: `${digits}ch` }}>
        {batter.balls}
      </span>
    </span>
  );
}

/** Who bowls. Until the next one is named their side stands there. */
export function Bowler({ bowler, side, size }: { bowler: BowlerNow | null; side: Forms; size: number }) {
  return (
    <span className={cn(css.person, css.now)} style={{ fontSize: size }}>
      <Narrow forms={bowler ? nameForms(bowler.name) : side} size={size} least={size * 0.86} className={css.name} />
      {bowler && (
        <>
          <b className={css.runs}>{bowler.figures}</b>
          <span className={css.balls}>{bowler.overs}</span>
        </>
      )}
    </span>
  );
}

const Bat = () => (
  <svg viewBox="-14 -14 28 28" className={css.bat} aria-hidden="true">
    <path transform="rotate(38)" d="M-1.7-12.6q0-1.2 1.7-1.2t1.7 1.2V-5.2q.3 1.6 2 2.2V10.6q0 2.6-3.7 2.6T-3.7 10.6V-3q1.7-.6 2-2.2z" fill="currentColor" />
  </svg>
);

/** The balls of the over, `room` px at the most. A new over begins an empty row. */
export function Over({ balls, toCome, room, size: most, label = false }: { balls: OverBall[]; toCome: number; room: number; size: number; label?: boolean }) {
  const [over, setOver] = useState({ no: 0, bowled: balls.length });
  if (over.bowled !== balls.length) setOver({ no: over.no + (balls.length < over.bowled ? 1 : 0), bowled: balls.length });
  const { shown, size } = trayOf(balls, toCome, { room, size: most, least: 28, gap: 4, letter: 0.33 });
  return (
    <>
      {label && shown.length + toCome <= 6 && <span className={css.label}>This over</span>}
      <span key={over.no} className={cn(css.tray, over.no > 0 && css.fresh)}>
        {shown.map((ball, i) => (
          <Ball key={i} text={ballText(ball)} size={size} />
        ))}
        {Array.from({ length: toCome }, (_, i) => (
          <span key={`to-come-${i}`} className={css.dent} style={{ width: size, height: size }} />
        ))}
      </span>
    </>
  );
}

const KIND: Record<string, string> = { W: "wicket", "4": "four", "6": "six" };

export function Ball({ text, size }: { text: string; size: number }) {
  return (
    <span className={css.ball} data-kind={KIND[text]} data-long={text.length > 1 ? "" : undefined} style={{ minWidth: size, height: size, fontSize: size * 0.69, padding: text.length > 2 ? "0 5px" : undefined }}>
      {text === "0" ? <span className={css.dot} /> : text}
    </span>
  );
}

// ---- the line under the score -----------------------------------------------------

/** What stands there; what is needed and a wicket on a field of their own. */
export interface Under {
  id: string;
  field: MaterialName | null;
  text: ReactNode;
}

export function underOf(line: BarLine | null, out: JustOut | null, small = false): Under {
  if (out) return { id: `out-${out.no}`, field: "wicket", text: <Out {...out} /> };
  if (!line) return { id: "none", field: null, text: null };
  // Only what is needed is worth the one bright field.
  if (line.strong && line.facts.length > 0 && line.text) return { id: line.id, field: "call", text: <Need forms={line.text} size={small ? 20 : 22} /> };
  return { id: line.id, field: null, text: <Say line={line} small={small} /> };
}

/** "Need 19 from 8 balls", the numbers larger; where there is no room "Need 104 from 96". */
export const Need = ({ forms, size }: { forms: string[]; size: number }) => (
  <Narrow forms={[...new Set([...forms, forms[0]!.replace(/ balls?$/, "")])]} size={size} least={19} wide={94} narrow={75} className={css.need}>
    {(text) => <Numbers text={text} />}
  </Narrow>
);

/** "Wicket Carter 1 (2)" */
function Out({ name, runs, balls }: Partial<LastOut>) {
  const made = (who: string) => `${who} ${runs} (${balls})`;
  return (
    <Narrow forms={name ? [made(name), made(surnameOf(name)), ""] : ""} size={23} least={20.5} wide={96} narrow={75} className={cn(css.need, css.gone)}>
      {(text) => (
        <>
          <b>Wicket</b> {text}
        </>
      )}
    </Narrow>
  );
}

/** One thing at a time: a sentence on up to two lines, or a few facts beside each other. */
export function Say({ line, small = false }: { line: BarLine; small?: boolean }) {
  if (!line.text) return <LineFacts facts={line.facts} height={40} gap={16} max={small ? 23 : 27} min={19.5} labelClass={css.factLabel} valueClass={css.factValue} />;
  return (
    <span className={css.sentence} data-strong={line.strong ? "" : undefined}>
      {line.text.find((t) => t.length < 52) ?? line.text.at(-1)}
    </span>
  );
}

/** Before the match it has the whole height: a sentence in large letters, the tournament over the ground. */
export function Before({ line, size = 27 }: { line: BarLine | null; size?: number }) {
  return (
    <span className={css.before} style={{ fontSize: size }}>
      {line ? line.text?.[0] : <span className={css.versus}>v</span>}
      {line?.facts.slice(0, 2).map((f) => (
        <Narrow key={f.value} forms={f.value} size={size} least={20} wide={96} className={css.where} />
      ))}
    </span>
  );
}
