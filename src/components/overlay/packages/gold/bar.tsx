"use client";

/**
 * The score bar. Each side has a wing that begins with a field of its enamel
 * and its crest; between them stands the plate, and the blade cuts it in two
 * from edge to edge: the runs on one side, the balls on the other, above what
 * has been and below what is needed.
 */

import { memo, useContext, useEffect } from "react";
import { cn } from "~/lib/utils";
import type { SideNo } from "../parts";
import { ballText, nameForms, teamForms, trayOf, useBar, type Bar, type BarPlay, type BatterNow, type MatchSide, type OverBall } from "../shared";
import { MotionPreferenceContext } from "../motion";
import type { OverlayElementProps } from "../types";
import { OnMore, Swap } from "./change";
import { g, inkOf } from "./colours";
import { Corner } from "./corner";
import { Crest } from "./crest";
import { Art, Bat, enamel, glass, slab, SPOT, type Pen, type Stop } from "./draw";
import css from "./gold.module.css";
import { At, inTwo, Name } from "./letters";
import { Root } from "./root";
import { Blade, Fallen, Made, Strip, Total, type StripPlace } from "./score";
import { loadPictures } from "./word";

// Where things stand on the picture. A cut is named by where it passes the height `MID`.
const MID = 997;
const WING = { top: 952, foot: 1042, end: 124, field: 280, plate: 966 };
const PLATE = { top: 942, foot: 1046, left: 712, right: 1208, enamel: 824, strip: 1003.5, cut: 1064 };
const ROWS = [986.2, 1028.8] as const;
const across = (x: number) => 1920 - x;

const LINE: StripPlace = { mid: MID, top: PLATE.strip, foot: PLATE.foot - 2.4, from: PLATE.enamel + 9, to: PLATE.right - 1, cut: PLATE.cut, edge: PLATE.top - 9 };

export function ScoreBug(props: OverlayElementProps["scoreBug"]) {
  const bar = useBar(props);
  const { respectReducedMotion: preview } = useContext(MotionPreferenceContext);
  // The bar is on air long before the first event card.
  useEffect(() => {
    if (!preview) loadPictures();
  }, [preview]);
  const { last_wicket: out } = props.state;
  const fallen = { name: out?.name ?? null, runs: out?.runs ?? 0 };
  if (props.layout === "compact") return <Corner {...bar} fallen={fallen} />;
  const { left, right, play, facing, line } = bar;
  const place = play ? LINE : { ...LINE, from: PLATE.left + 1, cut: null };
  const over = play && overOf(play);
  return (
    <Root label="Score" className={cn(props.layout === "top" && css.onTop)}>
      <div className={cn(css.half, css.leftHalf)}>
        <div className={css.wing}>
          <Wing side={left.no} at="left" rows={!!play && !play.alone} />
          {play ? <Batters play={play} side={left} /> : <Facing side={left} score={facing!.left} at="left" />}
        </div>
      </div>
      <div className={cn(css.half, css.rightHalf)}>
        <div className={css.wing}>
          <Wing side={right.no} at="right" rows={!!play?.bowler} />
          {over ? <Bowling bowler={play!.bowler} over={over} side={right} /> : <Facing side={right} score={facing!.right} at="right" />}
        </div>
      </div>
      {play && <Marks {...play} />}
      <div className={css.plate}>
        <Plate side={play ? left.no : null} />
        {play ? <Score play={play} left={left} right={right} /> : <Middle text={facing!.middle} />}
        <Strip line={line && over?.beside?.label === "Target" ? withoutTarget(line) : line} place={place} />
        {play && (
          <OnMore count={play.wickets}>
            <Fallen {...fallen} place={place} />
          </OnMore>
        )}
      </div>
      <Crest team={left} size={128} className={cn(css.barCrest, css.atLeft)} />
      <Crest team={right} size={128} className={cn(css.barCrest, css.atRight)} />
    </Root>
  );
}

/** The target stands beside the balls already. */
const withoutTarget = (line: NonNullable<Bar["line"]>) => ({ ...line, facts: line.facts.filter((f) => f.label !== "Target") });

// ---- the ground -----------------------------------------------------------------

export const Wing = memo(function Wing({ side, at, rows, field = WING.field }: { side: SideNo; at: "left" | "right"; rows: boolean; field?: number }) {
  const { top, foot, end, plate } = WING;
  const left = at === "left";
  /** Both are drawn as the left one is: `x` is measured from the end of the wing. */
  const x = (from: number) => (left ? from : across(from));
  const part = (a: number, b: number, y0 = top, y1 = foot) => slab(Math.min(x(a), x(b)), Math.max(x(a), x(b)), y0, y1, MID);
  const over = (pen: Pen, a: number, b: number, stops: Stop[]) => pen.over(x(a), x(b), stops);
  const all = part(end, plate);
  return (
    <Art box={left ? [60, 900, 910, 180] : [950, 900, 910, 180]}>
      {(pen) => (
        <>
          <path d={part(end - 6, plate, top + 6, foot + 2)} opacity={0.42} filter={pen.soft(5)} />
          {pen.double(x(end), top, foot, left ? -1 : 1, { m: MID })}
          <path d={part(end, plate, top - 1.5, foot + 1.5)} fill={g("gap")} />
          {glass(pen, all, top, foot)}
          <path d={part(520, 610)} fill={over(pen, 500, 630, [[0, g("lit"), 0], [0.5, g("lit"), 0.1], [1, g("lit"), 0]])} />
          <path d={part(624, 640)} fill={over(pen, 604, 660, [[0, g("lit"), 0], [0.5, g("lit"), 0.1], [1, g("lit"), 0]])} />
          <path d={part(end, plate, top, top + 4)} fill={pen.down(top, top + 4, [[0, g("lit"), 0.5], [1, g("sky"), 0.16]])} />
          {/* The enamel ends hard, along the cut, and once more in thinner and thinner blades. */}
          <path d={part(end, field + 2.5)} fill={g("gap")} />
          {enamel(pen, side, Math.min(x(end), x(field)), Math.max(x(end), x(field)), top, foot, MID)}
          {[[7, 5], [16, 3.2], [23.4, 1.8]].map(([from, w]) => (
            <path key={from} d={part(field + from!, field + from! + w!)} fill={inkOf(side)("glow")} />
          ))}
          <path d={part(end, plate, top, top + 1.5)} fill={over(pen, end, plate, [[0, "#fff", 0.8], [0.24, g("lit"), 0.5], [0.48, "#fff"], [0.76, g("lit"), 0.45], [1, "#fff", 0.3]])} />
          <ellipse cx={x(528)} cy={top + 0.8} rx={74} ry={2.1} fill={pen.spot(SPOT)} />
          <path d={part(end, plate, foot - 3.4, foot - 1.8)} fill={g("gap")} opacity={0.7} />
          <path d={part(end, plate, foot - 1.8, foot)} fill={pen.keel(x(end), x(plate), [0.48])} />
          {rows && <path d={`M${x(330)} 996H${x(690)}V997.2H${x(330)}Z`} fill={over(pen, 330, 690, [[0, g("lit"), 0], [0.1, g("lit"), 0.34], [0.9, g("lit"), 0.34], [1, g("lit"), 0]])} />}
        </>
      )}
    </Art>
  );
});

export const Plate = memo(function Plate({ side, line = true }: { side: SideNo | null; line?: boolean }) {
  const { top, foot, left, right, strip } = PLATE;
  const [y0, y1] = [top + 2.8, foot - 2.4];
  const from = side ? PLATE.enamel : left + 1;
  const lamp = `translate(960 ${top - 4}) scale(1 0.4) translate(-960 ${4 - top})`;
  return (
    <>
      <Art box={[640, 900, 640, 180]}>
        {(pen) => (
          <>
            <path d={slab(left - 9, right + 9, top + 6, foot - 3, MID)} opacity={0.6} filter={pen.soft(6)} />
            {pen.double(left, top, foot, -1, { m: MID, w: 3 })}
            {pen.double(right, top, foot, 1, { m: MID, w: 3 })}
            {/* Its outline: gold where the light falls on it, steel for the rest. */}
            <path d={slab(left - 1, right + 1, top, foot, MID)} fill={pen.over(left, right, [[0, g("steel-2")], [0.16, g("steel-1")], [0.34, g("metal-4")], [0.45, g("metal-1")], [0.5, "#fff"], [0.55, g("metal-1")], [0.66, g("metal-4")], [0.84, g("steel-1")], [1, g("steel-2")]])} />
            <path d={slab(left, right, top + 2, foot - 1.8, MID)} fill={g("gap")} />
            <path d={slab(from, right - 1, y0, y1, MID)} fill={g("night")} />
            <g transform={lamp}>
              <path d={slab(from, right - 1, y0, y1, MID)} transform={`translate(960 ${top - 4}) scale(1 2.5) translate(-960 ${4 - top})`} fill={pen.round(960, top - 4, 210, [[0, g("lamp-0"), 0.85], [0.2, g("lamp-0"), 0.42], [0.5, g("lamp-1"), 0.26], [1, g("lamp-1"), 0]])} />
            </g>
            <path d={slab(1160, 1196, y0, y1, MID)} fill={pen.over(1140, 1210, [[0, g("lit"), 0], [0.5, g("lit"), 0.1], [1, g("lit"), 0]])} />
            {side && (
              <>
                {enamel(pen, side, left + 1, from, y0, y1, MID)}
                <path d={slab(from - 0.5, from + 9.6, y0, y1, MID)} fill={g("gap")} />
                {pen.double(from + 1.6, y0, y1, 1, { m: MID, w: 2.4, gap: 2.8, hair: 1.1 })}
              </>
            )}
            {line && <path d={slab(side ? from + 9 : from, right - 1, strip, y1, MID)} fill={pen.down(strip, y1, [[0, g("well-0")], [0.3, g("well-0")], [1, g("well-1")]])} />}
            {line && <path d={slab(side ? from + 9 : from, right - 1, strip, strip + 1.4, MID)} fill={pen.keel(from, right, [0.62])} />}
            <ellipse cx={962} cy={top} rx={150} ry={13} fill={pen.spot([[0, "#fff", 0.5], [0.5, g("metal-1"), 0.12], [1, g("metal-1"), 0]])} />
            <ellipse cx={962} cy={top + 1.2} rx={96} ry={2.6} fill={pen.spot(SPOT)} />
          </>
        )}
      </Art>
      {side && <Blade x={PLATE.cut} mid={MID} y0={LINE.edge} y1={LINE.foot + 7} to={strip + 1.4} />}
    </>
  );
});

// ---- the score --------------------------------------------------------------------

function Score({ play, left, right }: { play: BarPlay; left: MatchSide; right: MatchSide }) {
  const code = left.code.length > 3 ? { x: 733, w: 93 } : { x: 744, w: 78 };
  // The line under it begins where the cut is by then.
  return (
    <>
      <div style={{ color: inkOf(left.no)("ink") }}>
        <At x={code.x} y={989} w={code.w}>
          <Name forms={left.code} max={38} min={20} wide={90} className={css.code} />
        </At>
        <At x={code.x - 11} y={1022} w={code.w - 4}>
          <Name forms={[`v ${right.code}`, right.code]} max={22} min={19} wide={86} className={css.against} />
        </At>
      </div>
      <At x={949} y={994.8} w={212} to="middle" className={css.score}>
        <Total {...play} />
      </At>
      <At x={1144} y={992.6} w={140} to="middle" className={css.overs}>
        <b>{play.overs}</b>
        {play.of !== null && <span>/{play.of}</span>}
      </At>
    </>
  );
}

/** No ball in play: what stands between the sides. */
const Middle = ({ text }: { text: string[] }) =>
  text[0] === "v" ? (
    <At x={962} y={993} to="middle" className={css.versus}>
      v
    </At>
  ) : (
    <At x={962} y={988} w={452} to="middle" className={css.middle}>
      <Name forms={text} max={40} min={26} wide={84} />
    </At>
  );

// ---- the wings --------------------------------------------------------------------

function Batters({ play, side }: { play: BarPlay; side: MatchSide }) {
  const [first, second] = play.batters;
  // Before the openers are known the wing has its side's name.
  if (!first && !second) return <Facing side={side} score={null} at="left" />;
  const wide = play.batters.some((b) => b && b.balls > 99);
  const row = (b: BatterNow | null, y: number) => (
    <Swap id={b?.id ?? b?.name ?? "none"} value={b} by="slide">
      {(b) =>
        b ? (
          <At x={350} y={y} w={327} className={cn(css.batter, b.striker && css.on)}>
            <Name forms={nameForms(b.name)} max={32} min={21} />
            <b>{b.runs}</b>
            <span style={{ width: wide ? 47 : 34 }}>{b.balls}</span>
          </At>
        ) : (
          <At x={350} y={y - 1} className={css.quiet}>
            New batter
          </At>
        )
      }
    </Swap>
  );
  if (play.alone) {
    return (
      <>
        <Strike down={21.3} />
        {row(first ?? second, 1008)}
      </>
    );
  }
  return (
    <>
      {(first?.striker || second?.striker) && <Strike down={second?.striker ? 42.6 : 0} />}
      {row(first, ROWS[0])}
      {row(second, ROWS[1])}
    </>
  );
}

/** Who is on strike: their row is lit and has the bat. Only this moves when they run. */
const Strike = ({ down }: { down: number }) => (
  <div className={css.strike} style={{ transform: `translateY(${down}px)` }}>
    <span />
    <Bat />
  </div>
);

/** The balls of the over, and what stands beside them; a long over takes that room too. */
function overOf({ bowler, balls, toCome, target }: BarPlay) {
  const tray = (room: number) => ({ balls, toCome, ...trayOf(balls, toCome, { room, size: 29, least: 26, gap: 5, letter: 0.34 }) });
  const short = tray(214);
  if (!bowler || balls.length + toCome > 7 || short.shown.length < balls.length) return { ...tray(351), beside: null };
  const beside = target ? { label: "Target", value: String(target) } : bowler.economy ? { label: "Econ", value: bowler.economy } : null;
  return { ...short, beside };
}

function Bowling({ bowler, over, side }: { bowler: BarPlay["bowler"]; over: ReturnType<typeof overOf>; side: MatchSide }) {
  if (!bowler) return <Facing side={side} score={null} at="right" />;
  const { beside } = over;
  return (
    <>
      <Swap id={bowler.id ?? bowler.name} value={bowler} by="slide">
        {(b) => (
          <At x={1243} y={ROWS[0]} w={351} className={cn(css.batter, css.on)}>
            <Name forms={nameForms(b.name)} max={32} min={21} />
            <b>{b.figures}</b>
            <span style={{ width: b.overs.length > 3 ? 47 : 38 }}>{b.overs}</span>
          </At>
        )}
      </Swap>
      <Over {...over} />
      {beside && (
        <At x={1594} y={ROWS[1]} to="end" className={css.beside}>
          {beside.label} <b>{beside.value}</b>
        </At>
      )}
    </>
  );
}

function Over({ balls, shown, size, toCome }: { balls: OverBall[]; shown: OverBall[]; size: number; toCome: number }) {
  return (
    <div className={css.over}>
      {shown.map((b, i) => (
        <Ball key={`${balls.length - shown.length + i}-${b.token}`} ball={b} size={size} />
      ))}
      {Array.from({ length: toCome }, (_, i) => (
        <span key={`to-come-${i}`} className={css.socket} style={{ width: size, height: size }} />
      ))}
    </div>
  );
}

const KIND: Partial<Record<OverBall["kind"], string>> = { four: css.four, six: css.six, wicket: css.wicket, dot: css.dot, event: css.dot };

/** A ball of the over in its socket; what is longer than a letter makes it longer. */
export function Ball({ ball, size }: { ball: OverBall; size: number }) {
  const text = ball.kind === "dot" ? "" : ballText(ball);
  return (
    <span className={cn(css.ball, KIND[ball.kind])} style={{ minWidth: size, height: size, fontSize: Math.max(19, size * (text.length > 1 ? 0.66 : 0.76)), padding: text.length > 1 ? "0 5px" : undefined, fontStretch: text.length > 1 ? "66%" : undefined }}>
      {text}
    </span>
  );
}

/** No ball in play, or nobody there yet: the side's name, and what it made. */
function Facing({ side, score, at }: { side: MatchSide; score: string | null; at: "left" | "right" }) {
  const place = at === "left" ? { x: 350, w: 338 } : { x: 1232, w: 344 };
  const lines = score || side.name.length < 20 ? [] : inTwo(side.name);
  return (
    <div className={cn(css.facing, at === "right" && css.toRight)}>
      {score ? (
        <>
          <At {...place} y={982}>
            <Name forms={teamForms(side.name, side.code)} max={30} min={24} wide={84} />
          </At>
          <At x={at === "left" ? place.x : place.x + place.w} y={1028} to={at === "left" ? "start" : "end"} className={css.made}>
            <Made score={score} />
          </At>
        </>
      ) : lines.length > 1 ? (
        lines.map((line, i) => (
          <At key={i} {...place} y={ROWS[i]! - 1}>
            <Name forms={line} max={28} min={22} wide={84} />
          </At>
        ))
      ) : (
        <At {...place} y={1010}>
          <Name forms={teamForms(side.name, side.code)} max={38} min={24} wide={84} />
        </At>
      )}
    </div>
  );
}

// ---- marks ------------------------------------------------------------------------

/** They come up from behind the wings where something is different for a while. */
function Marks({ powerplay, freeHit }: Pick<BarPlay, "powerplay" | "freeHit">) {
  return (
    <>
      <div className={cn(css.mark, css.markLeft)}>
        <Swap id={powerplay ? "on" : "off"} value={powerplay} by="rise">
          {(on) => on && <span className={css.powerplay}>Powerplay</span>}
        </Swap>
      </div>
      <div className={cn(css.mark, css.markRight)}>
        <Swap id={freeHit ? "on" : "off"} value={freeHit} by="rise">
          {(on) => on && <span className={css.freeHit}>Free hit</span>}
        </Swap>
      </div>
    </>
  );
}
