"use client";

/** The bar where the stream has room for a corner only: the same plate, and the blade cuts all of it, runs and batters from balls and bowler. */

import { memo } from "react";
import { cn } from "~/lib/utils";
import type { SideNo } from "../parts";
import { nameForms, teamForms, type Bar, type BarPlay, type BatterNow, type MatchSide } from "../shared";
import { OnMore, Swap } from "./change";
import { g, inkOf } from "./colours";
import { Crest } from "./crest";
import { Art, Bat, enamel, glass, lean, slab, SPOT } from "./draw";
import css from "./gold.module.css";
import { At, Name } from "./letters";
import { Root } from "./root";
import { Blade, Fallen, Made, Strip, Total, type StripPlace } from "./score";

const MID = 950;
const BOX = { top: 858, foot: 1042, left: 107, right: 621, cut: 428 };
/** Under the score, under the first row, over the line. */
const [A, B, C] = [924, 963, 1002] as const;
const LINE: StripPlace = { mid: MID, top: C, foot: BOX.foot, from: BOX.left, to: BOX.right, cut: BOX.cut, edge: BOX.top - 8 };

export function Corner({ left, right, play, facing, line, fallen }: Bar & { fallen: { name: string | null; runs: number } }) {
  const middle = facing && facing.middle[0] !== "v" ? facing.middle : null;
  // Two sides that face each other have a row each: lower ones where something stands under them.
  const rows = middle ? ([BOX.top, 910, 962] as const) : ([BOX.top, 930, C] as const);
  return (
    <Root label="Score">
      {play && (
        <div className={css.cornerMarks}>
          <Swap id={`${play.powerplay}-${play.freeHit}`} value={play} by="rise">
            {({ powerplay, freeHit }) => (
              <>
                {freeHit && <span className={css.freeHit}>Free hit</span>}
                {powerplay && <span className={css.powerplay}>Powerplay</span>}
              </>
            )}
          </Swap>
        </div>
      )}
      <div className={css.corner}>
        <Ground side={play ? left.no : null} />
        {play ? (
          <Playing play={play} left={left} />
        ) : (
          <>
            <Side side={left} score={facing!.left} y0={rows[0]} y1={rows[1]} />
            <Side side={right} score={facing!.right} y0={rows[1]} y1={rows[2]} />
            {middle && (
              <At x={106} y={992} w={462} className={css.cornerMiddle}>
                <Name forms={middle} max={30} min={22} wide={84} />
              </At>
            )}
          </>
        )}
        <Strip line={line} place={play ? LINE : { ...LINE, cut: null }} />
        {play && (
          <OnMore count={play.wickets}>
            <Fallen {...fallen} place={LINE} />
          </OnMore>
        )}
      </div>
      {play && <Crest team={left} size={96} className={css.cornerCrest} />}
    </Root>
  );
}

const Ground = memo(function Ground({ side }: { side: SideNo | null }) {
  const { top, foot, left, right } = BOX;
  const strip = (x0: number, x1: number, y0: number, y1: number) => slab(x0, x1, y0, y1, MID);
  return (
    <Art box={[40, 830, 650, 240]}>
      {(pen) => (
        <>
          <path d={strip(left - 5, right + 5, top + 6, foot)} opacity={0.5} filter={pen.soft(6)} />
          {pen.double(right, top, foot, 1, { m: MID, w: 2.6 })}
          <path d={strip(left - 1, right + 1, top - 1.6, foot + 1.8)} fill={pen.over(left, right, [[0, g("metal-1")], [0.1, g("metal-4")], [0.3, g("steel-1")], [0.55, "#fff"], [0.8, g("steel-1")], [1, g("steel-2")]])} />
          {glass(pen, strip(left, right, top, foot), top, foot)}
          <path d={strip(left, right, top, A)} fill={pen.round(left + 270, top - 4, 260, [[0, g("lamp-0"), 0.5], [0.3, g("lamp-0"), 0.2], [1, g("lamp-1"), 0]], 0.4)} />
          <path d={strip(right - 60, right - 24, top, C)} fill={g("lit")} opacity={0.05} />
          {side && (
            <>
              {enamel(pen, side, left, CELL, top, A, MID)}
              <path d={strip(CELL, CELL + 8, top, A)} fill={g("gap")} />
              {pen.double(CELL + 1.4, top, A, 1, { m: MID, w: 2.2, gap: 2.6, hair: 1 })}
              <path d={strip(left, right, A - 1, A)} fill={g("gap")} />
              <path d={strip(left, right, A, A + 1.3)} fill={g("lane")} />
              <path d={`M140 ${B - 0.6}H590V${B + 0.6}H140Z`} fill={pen.over(140, 590, [[0, g("lit"), 0], [0.1, g("lit"), 0.3], [0.9, g("lit"), 0.3], [1, g("lit"), 0]])} />
            </>
          )}
          <path d={strip(left, right, C, foot)} fill={pen.down(C, foot, [[0, g("well-0")], [0.3, g("well-0")], [1, g("well-1")]])} />
          <path d={strip(left, right, C, C + 1.4)} fill={pen.keel(left, right, [0.7])} />
          <ellipse cx={400} cy={top - 0.4} rx={110} ry={2.4} fill={pen.spot(SPOT)} />
        </>
      )}
    </Art>
  );
});
/** Where the enamel under the code ends. */
const CELL = 226;

function Playing({ play, left }: { play: BarPlay; left: MatchSide }) {
  const { bowler } = play;
  const [first, second] = play.batters;
  const batter = (b: BatterNow | null, y: number) => (
    <Swap id={b?.id ?? b?.name ?? "none"} value={b} by="slide">
      {(b) =>
        b ? (
          <At x={150} y={y} w={246} className={cn(css.batter, css.small, b.striker && css.on)}>
            <Name forms={nameForms(b.name)} max={27} min={20} />
            <b>{b.runs}</b>
            <span style={{ width: 36 }}>{b.balls}</span>
          </At>
        ) : (
          <At x={150} y={y} className={cn(css.quiet, css.small)}>
            New batter
          </At>
        )
      }
    </Swap>
  );
  return (
    <>
      <div style={{ color: inkOf(left.no)("ink") }}>
        <At x={168} y={903} w={76} className={css.code}>
          <Name forms={left.code} max={34} min={20} wide={88} />
        </At>
      </div>
      <At x={357} y={910} w={190} to="middle" className={cn(css.score, css.small)}>
        <Total {...play} />
      </At>
      <At x={556} y={906} w={160} to="middle" className={css.overs}>
        <b>{play.overs}</b>
        {play.of !== null && <span>/{play.of}</span>}
      </At>
      <Blade x={BOX.cut} mid={MID} y0={LINE.edge} y1={LINE.foot + 7} to={C + 1.4} />
      {(first?.striker || second?.striker) && (
        <div className={cn(css.strike, css.small)} style={{ transform: `translateY(${second?.striker && !play.alone ? B - A : 0}px)` }}>
          <Bat />
        </div>
      )}
      {batter(play.alone ? (first ?? second) : first, 953)}
      {!play.alone && batter(second, 992)}
      <Swap id={bowler?.id ?? bowler?.name ?? "none"} value={bowler} by="slide">
        {(b) =>
          b && (
            <>
              <At x={lean(BOX.cut, 953, MID) + 18} y={953} w={164} className={cn(css.batter, css.small, css.on)}>
                <Name forms={nameForms(b.name)} max={27} min={20} />
              </At>
              <At x={lean(BOX.cut, 992, MID) + 18} y={992} className={cn(css.batter, css.small, css.on)}>
                <b style={{ marginLeft: 0 }}>{b.figures}</b>
                <span>{b.overs}</span>
              </At>
            </>
          )
        }
      </Swap>
    </>
  );
}

/** One of two sides facing each other: its colour with its crest, its name, what it made. */
function Side({ side, score, y0, y1 }: { side: MatchSide; score: string | null; y0: number; y1: number }) {
  const y = (y0 + y1) / 2;
  const x = lean(BOX.left, y, MID);
  const size = y1 - y0 - 6;
  return (
    <>
      <Art box={[40, y0 - 4, 650, y1 - y0 + 8]}>
        {(pen) => (
          <>
            {enamel(pen, side.no, BOX.left, BOX.left + 92, y0, y1, MID)}
            <path d={slab(BOX.left + 92, BOX.left + 95, y0, y1, MID)} fill={g("gap")} />
            <path d={slab(BOX.left + 97, BOX.left + 100, y0, y1, MID)} fill={inkOf(side.no)("glow")} />
            <path d={slab(BOX.left, BOX.right, y1 - 1.2, y1, MID)} fill={g("lane")} />
          </>
        )}
      </Art>
      <span className={css.place} style={{ left: x + 47 - size * 0.41, top: y0 + 3 }}>
        <Crest team={side} size={size} />
      </span>
      <At x={x + 118} y={y + 11} w={score ? 250 : 370} className={css.facing}>
        <Name forms={teamForms(side.name, side.code)} max={32} min={22} wide={84} />
      </At>
      {score && (
        <At x={lean(BOX.right, y, MID) - 20} y={y + 13} to="end" className={cn(css.made, css.small)}>
          <Made score={score} />
        </At>
      )}
    </>
  );
}
