"use client";

/** The bar before the match, between two innings and after it: both sides face each other, and between them stands what it is about. */

import type { Bar } from "../shared/bar";
import { Fit, teamForms } from "../shared/fit";
import type { MatchSide } from "../shared/marks";
import { A0, B1, Ends, FIGURES, FOOT, GLASS, MID, PLATE, x } from "./bar-parts";
import { el, paint } from "./colour";
import styles from "./electric.module.css";
import { usePage } from "./info-cell";
import { On, Rows, Words } from "./letters";
import { Art, Cast, Enamel, Flare, Glass, Glow, Lean, Rail, Slat } from "./material";

/** Where the glass between them begins and ends. */
const [A1, B0] = [656, 1266];

export function Facing({ bar, facing }: { bar: Bar; facing: NonNullable<Bar["facing"]> }) {
  const { left, right } = bar;
  const [a, b] = [paint(left.no)("lamp"), paint(right.no)("lamp")];
  return (
    <>
      <Art width={1920} height={97}>
        <Lean mid={MID}>
          <Ends left={left} right={right} from={A1} to={B0} />
          <Glass {...GLASS} x1={A1} x2={B0} />
          <Glow cx={961} cy={FOOT + 6} rx={280} ry={62} box={{ ...GLASS, x1: A1, x2: B0 }} stops={[[0, el("volt"), 0.32], [1, el("volt"), 0]]} />
          <Cast {...GLASS} from={A1 + 6} to={A1 + 42} opacity={0.62} />
          <Cast {...GLASS} from={B0 - 8} to={B0 - 40} opacity={0.55} />
          <Enamel {...PLATE} side={left.no} x1={A0} x2={A1} lamp={A1 - 160} streaks={[[A0 + 215, 22, 0.13]]} bays={[[A0 - 14, A0 + 104, 0.95]]} seams={[[A0 + 104, 0.45]]} />
          <Slat {...PLATE} x={A1 + 2} width={7} side={left.no} kind="edge" />
          <Slat {...PLATE} x={B0 - 9} width={7} side={right.no} kind="edge" />
          <Enamel {...PLATE} side={right.no} x1={B0} x2={B1} lamp={B0 + 160} streaks={[[B0 + 262, 44, 0.05]]} bays={[[B1 - 96, B1 + 14, 0.95]]} seams={[[B1 - 98, 0.6]]} />
          <Rail x1={A0 - 20} x2={B1 + 20} y={FOOT} light={[[A0, a], [A1 - 20, a], [A1 + 90, el("volt")], [961, "#fff"], [B0 - 90, el("volt")], [B0 + 20, b], [B1, b]]} />
        </Lean>
        <Glow cx={961} cy={FOOT + 3} rx={260} ry={8} stops={[[0, el("volt"), 0.5], [1, el("volt"), 0]]} />
        <Flare x={x(A1 - 160, 0)} y={0.6} r={140} strong={0.9} />
        <Flare x={x(B0 + 160, 0)} y={0.6} r={140} strong={0.9} />
      </Art>
      <Half side={left} made={facing.left} from={A0 + 126} to={A1 - 20} inner="end" />
      <Middle bar={bar} said={facing.middle} />
      <Half side={right} made={facing.right} from={B0 + 24} to={B1 - 128} inner="start" />
    </>
  );
}

/** A side's name, and at the inner end of its plate what it made. A Test has two of those. */
function Half({ side, made, from, to, inner }: { side: MatchSide; made: string | null; from: number; to: number; inner: "start" | "end" }) {
  const wide = made ? (made.length > 7 ? 262 : 172) : 0;
  const [left, right] = inner === "end" ? [from, to - wide - (made ? 16 : 0)] : [from + wide + (made ? 16 : 0), to];
  return (
    <div className={styles.layer} style={{ color: paint(side.no)("on") }}>
      <span className={styles.layer} style={{ left, top: 6 }}>
        <Rows forms={teamForms(side.name, side.code)} width={right - left} height={80} most={2} max={made ? 38 : 46} min={26} className={styles.head} />
      </span>{" "}
      {made && (
        <On x={inner === "end" ? to : from} y={68} from={inner}>
          <Fit forms={made} max={60} min={32} className={styles.total} style={{ width: wide, textAlign: inner === "end" ? "right" : "left" }} />
        </On>
      )}
    </div>
  );
}

/** What is needed or how it ended, large, and over it the line that changes. Before the match it stands under the V. */
function Middle({ bar, said }: { bar: Bar; said: string[] }) {
  const page = usePage(bar.line);
  const width = B0 - A1 - 76;
  const before = bar.phase === "pre";
  const line = page && page.words?.[0] !== said[0] ? page : null;
  const fact = line?.facts[0];
  const forms = fact ? [`${fact.label} ${fact.value}`] : (line?.words ?? []);
  return (
    <div className={styles.layer} style={{ color: el("ink") }}>
      <On x={x(961, 60)} y={before ? 43 : line ? FIGURES : 64} from="center" width={width}>
        <Fit forms={said} max={before ? 42 : 40} min={26} className={before ? styles.num : styles.head} style={{ width, textAlign: "center", color: bar.phase === "break" ? el("volt-ink") : undefined }}>
          {(form) => <Words text={said[form]!} />}
        </Fit>
      </On>{" "}
      {line && (
        <On key={line.id} className={styles.arrive} x={x(961, 26)} y={before ? 78 : 33} from="center" width={width}>
          <Fit forms={forms} max={before ? 25 : 23} min={20} className={styles.name} style={{ width, textAlign: "center" }}>
            {(form) =>
              fact ? (
                <>
                  <span className={styles.lab} style={{ color: el("soft") }}>
                    {fact.label}
                  </span>{" "}
                  <Words text={fact.value} />
                </>
              ) : (
                <span className={styles.lab} style={{ color: el("soft") }}>
                  <Words text={forms[form]!} />
                </span>
              )
            }
          </Fit>
        </On>
      )}
    </div>
  );
}
