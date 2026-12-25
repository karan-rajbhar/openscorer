"use client";

import type { CSSProperties, ReactNode } from "react";
import type { SideNo } from "../parts";
import { teamForms, useBefore, type Bar as Said, type BarPlay, type BatterNow, type MatchSide } from "../shared";
import css from "./bar.module.css";
import { HEIGHT, paintField, paintGust, paintPlate, paintStrip, paintTab, paintWing, PLATE_SHAPE, SWEEPS, TAB, wingShape } from "./bar-paint";
import { Painted } from "./canvas";
import { Change } from "./change";
import { useAir, type MaterialName } from "./colours";
import { Medal } from "./medal";
import { TeamName } from "./names";
import { Narrow } from "./narrow";
import { outline } from "./paint";
import { paintSweep } from "./plate";
import { Batter, Before, Bowler, Need, Over, Say, underOf, type ScoreProps, type Under } from "./said";

export function Bar({ bar, out, first }: ScoreProps) {
  const { left, right, play, facing } = bar;
  const strong = (side: MatchSide) => first === null || first === side.no;
  return (
    <>
      <Tab on={!!play?.powerplay} from={984} mat="ink">
        Powerplay
      </Tab>
      <Tab on={!!play?.freeHit} from={1416} mat="call">
        Free hit
      </Tab>
      <Wing side={left.no}>{play?.batters.some(Boolean) ? <Batters play={play} side={left.no} /> : <Named side={left} made={facing?.left} strong={strong(left)} />}</Wing>
      <Wing side={right.no} back>
        {play ? <Bowling play={play} side={right} /> : <Named side={right} made={facing?.right} strong={strong(right)} back />}
      </Wing>
      {play ? <InPlay bar={bar} play={play} out={out} /> : <Between bar={bar} middle={facing?.middle ?? []} />}
      {[left, right].map((side, i) => (
        <span key={i} className={i ? css.second : css.first}>
          <Medal team={side} size={112} />
        </span>
      ))}
    </>
  );
}

/** A mark that stands out over the bar for as long as it is so. */
export function Tab({ on, from, mat, children }: { on: boolean; from: number; mat: MaterialName; children: string }) {
  const air = useAir();
  return (
    <Change id={String(on)} className={css.tab} comes={css.rises!} goes={css.sinks!}>
      {on && (
        <span className={css.tabText} style={{ left: from, width: TAB.width, color: `var(--air-${mat}-on)` }}>
          <Painted width={TAB.width} height={TAB.height} pad={24} paint={paintTab} from={{ mat: air.material(mat) }} />
          <span>{children}</span>
        </span>
      )}
    </Change>
  );
}

// ---- both wings ------------------------------------------------------------------

/** The letters on a side's strip. */
export const inked = (side: SideNo) => ({ "--on": `var(--air-side${side}-strip-on)`, "--soft": `var(--air-side${side}-strip-soft)` }) as CSSProperties;

function Wing({ side, back = false, children }: { side: SideNo; back?: boolean; children: ReactNode }) {
  const air = useAir();
  return (
    <div className={back ? css.right : css.left} style={inked(side)}>
      <Painted x={back ? 1350 : 116} width={454} height={HEIGHT} pad={40} paint={paintWing} from={{ back, mat: air.material("pearl"), dye: air.side(side) }} />
      {children}
    </div>
  );
}

type Row = 0 | 1 | "both";

/** The strip under who is on strike and who bowls, cut where the wing is. `row`: both where there is one alone. */
function Strip({ side, back = false, row }: { side: SideNo; back?: boolean; row: Row }) {
  const dye = useAir().side(side);
  const h = row === "both" ? 80 : 40;
  return (
    <span className={css.whole} style={{ clipPath: `path("${outline(wingShape(back))}")` }}>
      <span className={css.strip} data-row={row}>
        <Painted x={back ? 1332 : 132} y={4} width={472} height={h} paint={paintStrip} from={{ x: back ? 1804 : 132, y: 4, h, back, dye }} />
      </span>
    </span>
  );
}

/** A side with nobody of it in play: its name, and what it made. */
function Named({ side, made, strong, back = false }: { side: MatchSide; made?: string | null; strong: boolean; back?: boolean }) {
  return (
    <>
      {strong && <Strip side={side.no} back={back} row="both" />}
      <span className={css.named} data-back={back ? "" : undefined} style={{ color: strong ? "var(--on)" : undefined }}>
        <TeamName name={side.name} code={side.code} size={39} align={back ? "right" : "left"} />
        {made && <Narrow forms={made} size={46} least={24} wide={108} narrow={80} className={css.made} style={{ width: made.length > 6 ? 170 : 118 }} />}
      </span>
    </>
  );
}

/** Who stands in a row: the next one comes out from under the medal, where the last one went. */
const Row = ({ at, id, children }: { at: Row; id: string | null | undefined; children: ReactNode }) => (
  <Change id={id ?? "none"} className={css.row} comes={css.comesIn!} goes={css.goesOut!}>
    <span className={css.place} data-row={at}>
      {children}
    </span>
  </Change>
);

function Batters({ play: { batters, alone }, side }: { play: BarPlay; side: SideNo }) {
  const strike = batters.findIndex((b) => b?.striker);
  const digits = Math.max(2, ...batters.map((b) => String(b?.balls ?? 0).length));
  const rows: Array<[Row, BatterNow | null]> = alone ? [["both", batters[strike] ?? null]] : [[0, batters[0]], [1, batters[1]]];
  return (
    <>
      {strike >= 0 && <Strip side={side} row={alone ? "both" : (strike as Row)} />}
      <span className={css.rows}>
        {rows.map(([at, batter]) => (
          <Row key={at} at={at} id={batter && (batter.id ?? batter.name)}>
            <Batter batter={batter} size={29} digits={digits} />
          </Row>
        ))}
      </span>
    </>
  );
}

function Bowling({ play: { bowler, balls, toCome }, side }: { play: BarPlay; side: MatchSide }) {
  return (
    <>
      <Strip side={side.no} back row={0} />
      <span className={css.rows} data-back="">
        <Row at={0} id={bowler && (bowler.id ?? bowler.name)}>
          <Bowler bowler={bowler} side={teamForms(side.name, side.code)} size={29} />
        </Row>
      </span>
      <span className={css.over}>
        <Over balls={balls} toCome={toCome} room={342} size={32} label />
      </span>
    </>
  );
}

// ---- the plate -------------------------------------------------------------------

/** `gust`: the score; without one the plate is one field from silk to silk. */
function Plate({ bar: { left, right }, under, gust, children }: { bar: Said; under: Under; gust?: string; children?: ReactNode }) {
  const air = useAir();
  const ink = air.material("ink");
  const [one, two] = [air.side(left.no), air.side(right.no)];
  const whole = !gust;
  return (
    <div className={css.plate} data-whole={whole ? "" : undefined}>
      <Painted x={538} width={844} height={HEIGHT} pad={40} paint={paintPlate} from={{ ink, lamp: air.lamp, whole, one, two }} />
      {gust && <Gust of={gust} />}
      <Change id={under.id} className={css.whole} comes={css.wipesOn!} goes={css.wipesOff!}>
        {under.field && <Painted x={600} width={700} height={HEIGHT} paint={paintField} from={{ mat: air.material(under.field), whole }} />}
      </Change>
      <Painted x={538} width={620} height={HEIGHT} paint={paintSweep} from={{ shape: PLATE_SHAPE, ink, at: SWEEPS[0], dye: one }} />
      <Painted x={762} width={620} height={HEIGHT} paint={paintSweep} from={{ shape: PLATE_SHAPE, ink, at: SWEEPS[1], dye: two, back: true }} />
      <Narrow forms={left.code} size={28} least={19} wide={104} className={css.code} style={{ left: 564, color: one.on }} />
      <Narrow forms={right.code} size={28} least={19} wide={104} className={css.code} style={{ left: 1284, color: two.on }} />
      <span className={css.figures}>
        {children}
        <Change id={under.id} className={css.whole} comes={css.wipesOn!} goes={css.wipesOff!}>
          <span className={css.under} style={under.field ? { color: `var(--air-${under.field}-on)` } : undefined}>
            {under.text}
          </span>
        </Change>
      </span>
    </div>
  );
}

/** With every run a breath of light goes over the plate, behind the figures. */
function Gust({ of }: { of: string }) {
  const was = useBefore({ id: of });
  return (
    was && (
      <span key={of} className={css.gust}>
        <Painted width={260} height={HEIGHT} paint={paintGust} from={null} />
      </span>
    )
  );
}

function InPlay({ bar, play, out }: { bar: Said; play: BarPlay; out: ScoreProps["out"] }) {
  const score = `${play.runs}-${play.wickets}`;
  return (
    <Plate bar={bar} under={underOf(bar.line, out)} gust={score}>
      <span className={css.runs}>
        <Change id={score} className={css.whole} comes={css.rollsIn!} goes={css.rollsOut!}>
          <Narrow forms={score} size={64} least={50} wide={115} narrow={92} />
        </Change>
      </span>
      <span className={css.overs}>
        <b>{play.overs}</b>
        {play.of !== null && <span>/{play.of}</span>}
        <span className={css.word}>overs</span>
      </span>
    </Plate>
  );
}

/** Between two innings, before and after the match: what stands between the sides. */
function Between({ bar, middle }: { bar: Said; middle: string[] }) {
  const { line, phase } = bar;
  // "Innings break" once is enough.
  const more = line && line.text?.[0] !== middle[0] ? line : null;
  const turn = { id: more?.id ?? "none", field: null, text: more && <Say line={more} /> };
  if (phase === "pre") return <Plate bar={bar} under={{ ...turn, text: <span className={css.all}><Before line={more} /></span> }} />;
  const need = /^need/i.test(middle[0] ?? "");
  const said = need ? <Need forms={middle} size={26} /> : <Narrow forms={middle} size={32} least={24} wide={100} className={css.result} />;
  // What is needed stands below on its field, how it ended above: the other half has the turns.
  return (
    <Plate bar={bar} under={need ? { id: "need", field: "call", text: said } : turn}>
      <span className={css.upper}>
        <Change id={need ? turn.id : "end"} className={css.half} comes={css.wipesOn!} goes={css.wipesOff!}>
          {need ? turn.text : said}
        </Change>
      </span>
    </Plate>
  );
}
