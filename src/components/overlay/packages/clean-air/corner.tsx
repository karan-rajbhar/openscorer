"use client";

import type { ReactNode } from "react";
import { teamForms, type Bar as Said, type BarPlay, type BatterNow, type MatchSide } from "../shared";
import { inked, Tab } from "./bar";
import { paintStrip } from "./bar-paint";
import { Painted } from "./canvas";
import { Change } from "./change";
import { useAir } from "./colours";
import { BLOCK, paintCornerField, paintCornerPlate, paintSheet, paintSideRow, ROWS, SIDES } from "./corner-paint";
import css from "./corner.module.css";
import { Medal } from "./medal";
import { Narrow } from "./narrow";
import { outline } from "./paint";
import { Batter, Before, Bowler, Need, Over, Say, underOf, type ScoreProps, type Under } from "./said";

/** The score as a block of 600 x 196 in the corner. */
export function Corner({ bar, out, first }: ScoreProps) {
  const { left, right, play, facing } = bar;
  if (!play) {
    const made = [facing?.left ?? null, facing?.right ?? null];
    return (
      <>
        <Facing bar={bar} middle={facing?.middle ?? []} />
        {[left, right].map((side, i) => (
          <Side key={side.no} at={i as 0 | 1} side={side} made={made[i]!} strong={first === null || first === side.no} />
        ))}
      </>
    );
  }
  return (
    <>
      <Tab on={play.powerplay} from={262} mat="ink">
        Powerplay
      </Tab>
      <Tab on={play.freeHit} from={420} mat="call">
        Free hit
      </Tab>
      <Batters play={play} side={left} />
      <Bowling play={play} side={right} />
      <Score bar={bar} play={play} out={out} />
      <span className={css.medal}>
        <Medal team={left} size={94} />
      </span>
    </>
  );
}

/** The ink row: the score, and what stands beside it one above the other. */
function Plate({ under, side, children }: { under: Under; side: MatchSide | null; children: ReactNode }) {
  const air = useAir();
  return (
    <div className={css.plate} data-whole={side ? undefined : ""}>
      <Painted width={BLOCK.width} height={82} pad={36} paint={paintCornerPlate} from={{ ink: air.material("ink"), lamp: air.lamp, one: side && air.side(side.no) }} />
      <Change id={under.id} className={css.whole} comes={css.wipesOn!} goes={css.wipesOff!}>
        {under.field && <Painted width={BLOCK.width} height={82} paint={paintCornerField} from={{ mat: air.material(under.field), whole: !side }} />}
      </Change>
      {children}
      <Change id={under.id} className={css.whole} comes={css.wipesOn!} goes={css.wipesOff!}>
        <span className={css.under} style={under.field ? { color: `var(--air-${under.field}-on)` } : undefined}>
          {under.text}
        </span>
      </Change>
    </div>
  );
}

function Score({ bar, play, out }: { bar: Said; play: BarPlay; out: ScoreProps["out"] }) {
  const { left, line } = bar;
  const score = `${play.runs}-${play.wickets}`;
  return (
    <Plate under={underOf(line, out, true)} side={left}>
      <Narrow forms={left.code} size={27} least={19} wide={104} className={css.code} style={{ color: `var(--air-side${left.no}-on)` }} />
      <span className={css.runs}>
        <Change id={score} className={css.whole} comes={css.rollsIn!} goes={css.rollsOut!}>
          <Narrow forms={score} size={54} least={42} wide={112} narrow={90} />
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

function Batters({ play: { batters, alone }, side }: { play: BarPlay; side: MatchSide }) {
  const air = useAir();
  const dye = air.side(side.no);
  const strike = batters.findIndex((b) => b?.striker);
  const digits = Math.max(2, ...batters.map((b) => String(b?.balls ?? 0).length));
  const h = alone ? 72 : 36;
  const rows: Array<[number, BatterNow | null]> = alone ? [[18, batters[strike] ?? null]] : [[0, batters[0]], [36, batters[1]]];
  return (
    <div className={css.bat} style={inked(side.no)}>
      <Painted width={BLOCK.width} height={BLOCK.height} pad={36} paint={paintSheet} from={{ shape: ROWS.bat, mat: air.material("pearl"), dye }} />
      {strike >= 0 && (
        <span className={css.whole} style={{ clipPath: `path("${outline(ROWS.bat)}")` }}>
          <span className={css.strip} data-second={strike === 1 && !alone ? "" : undefined}>
            <Painted y={84} width={BLOCK.width} height={h} paint={paintStrip} from={{ x: 12, y: 84, h, back: false, dye }} />
          </span>
        </span>
      )}
      <span className={css.rows}>
        {rows.map(([top, batter]) => (
          <Change key={top} id={(batter && (batter.id ?? batter.name)) ?? "none"} className={css.whole} comes={css.comesIn!} goes={css.goesOut!}>
            <span className={css.person} style={{ top }}>
              <Batter batter={batter} size={26} digits={digits} />
            </span>
          </Change>
        ))}
      </span>
    </div>
  );
}

function Bowling({ play: { bowler, balls, toCome }, side }: { play: BarPlay; side: MatchSide }) {
  const air = useAir();
  return (
    <div className={css.bowl} style={inked(side.no)}>
      <Painted width={BLOCK.width} height={BLOCK.height} pad={36} paint={paintSideRow} from={{ shape: ROWS.bowl, mat: air.material("pearl"), dye: air.side(side.no) }} />
      <span className={css.bowler}>
        <Bowler bowler={bowler} side={teamForms(side.name, side.code)} size={25} />
      </span>
      <span className={css.over}>
        <Over balls={balls} toCome={toCome} room={200} size={28} />
      </span>
    </div>
  );
}

// ---- without a score --------------------------------------------------------------

function Facing({ bar: { line, phase }, middle }: { bar: Said; middle: string[] }) {
  // "Innings break" once is enough.
  const more = line && line.text?.[0] !== middle[0] ? line : null;
  const need = /^need/i.test(middle[0] ?? "");
  const turn: Under = { id: more?.id ?? "none", field: null, text: more && <Say line={more} small /> };
  if (phase === "pre") {
    return (
      <Plate under={{ ...turn, text: null }} side={null}>
        <Change id={turn.id} className={css.whole} comes={css.wipesOn!} goes={css.wipesOff!}>
          <span className={css.all}>
            <Before line={more} size={25} />
          </span>
        </Change>
      </Plate>
    );
  }
  const said = need ? <Need forms={middle} size={25} /> : <Narrow forms={middle} size={29} least={22} wide={98} className={css.result} />;
  return (
    <Plate under={need ? { id: "need", field: "call", text: said } : turn} side={null}>
      <span className={css.upper}>{need ? turn.text : said}</span>
    </Plate>
  );
}

/** A side and what it made. */
function Side({ at, side, made, strong }: { at: 0 | 1; side: MatchSide; made: string | null; strong: boolean }) {
  const air = useAir();
  const shape = SIDES[at];
  return (
    <div className={css.bat} style={inked(side.no)}>
      <Painted width={BLOCK.width} height={BLOCK.height} pad={36} paint={strong ? paintSideRow : paintSheet} from={{ shape, mat: air.material("pearl"), dye: air.side(side.no) }} />
      <span className={css.side} style={{ top: shape.y, color: strong ? "var(--on)" : undefined }}>
        <Medal team={side} size={50} />
        <Narrow forms={teamForms(side.name, side.code)} size={27} least={23} wide={98} className={css.sideName} />
        {made && <b>{made}</b>}
      </span>
    </div>
  );
}
