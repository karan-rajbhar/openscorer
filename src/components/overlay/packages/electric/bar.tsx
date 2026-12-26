"use client";

/** The score bar along the foot of the picture, or along its top. */

import { useState } from "react";
import type { Match } from "~/lib/match-types";
import { cn } from "~/lib/utils";
import { useBar, type Bar, type BarPlay } from "../shared/bar";
import { avatarOf, type BatterNow } from "../shared/derive";
import { inningsLabel, roundOf } from "../shared/facts";
import { Fit, nameForms, teamForms } from "../shared/fit";
import { scoreText, type MatchSide } from "../shared/marks";
import type { OverlayElementProps } from "../types";
import { A0, B1, Bat, BatShape, EndCrests, Ends, FIGURES, FOOT, Gauge, GLASS, Mark, MID, PLATE, Total, useEntry, WORDS, x } from "./bar-parts";
import { el, paint } from "./colour";
import { Corner } from "./corner";
import styles from "./electric.module.css";
import { Cup } from "./event-art";
import { Facing } from "./facing";
import { Info, useJust } from "./info-cell";
import { Figures, Letters, On } from "./letters";
import { Art, Band, Cast, Enamel, Flare, Glass, Glow, Lean, Lit, Rail, ref, Slashes, Slat, useArtId } from "./material";
import { Frame, RIM } from "./photo";

/** Where things stand in play, and how large. */
interface Plan {
  /** Ends of the score's plate, of its first part and of the cell beside it; how wide the two batters' cells are. */
  a1: number;
  seam: number;
  n1: number;
  cell: number;
  /** Letters, px. */
  code: number;
  overs: number;
  score: number;
  name: number;
  runs: number;
  balls: number;
  figures: number;
}
/** The frame of a photo, at the head of a cell. */
const LEAD = 114;
const FRAMED: Plan = { a1: 460, seam: 272, n1: 646, cell: 335, code: 32, overs: 30, score: 64, name: 31, runs: 42, balls: 25, figures: 34 };
/** Without a crest of its own the shield has the side's letters, and what stands beside it is longer. */
const LETTERED: Plan = { ...FRAMED, a1: 482, seam: 292, n1: 660, cell: 328 };
/** Most club matches have not one photo: then names and figures take the room. */
const BARE: Plan = { a1: 516, seam: 292, n1: 714, cell: 340, code: 35, overs: 34, score: 72, name: 36, runs: 50, balls: 29, figures: 40 };

/** Where the batters' cells begin, how far they are from each other, and where the bowler's plate begins. */
const cellsOf = ({ n1, cell }: Plan) => ({ s0: n1 + 3, pitch: cell + 3, b0: n1 + 19 + cell * 2 });

/** Whether anybody of the two sides has a photo. Settled once for a match: the bar never changes its build in play. */
function useFrames(match: Match | null): boolean {
  const [settled, settle] = useState<{ id: string; frames: boolean } | null>(null);
  if (match && settled?.id !== match.id) {
    const players = [match.team1, match.team2].flatMap((team) => team?.team_players ?? []);
    settle({ id: match.id, frames: players.some((p) => avatarOf(match, p.user_id)) });
  }
  return settled?.frames ?? false;
}

export function ScoreBar({ state, match, layout, sponsorLine }: OverlayElementProps["scoreBug"]) {
  const bar = useBar({ state, match, sponsorLine });
  const framed = useFrames(match);
  const entering = useEntry();
  const { left, right, play, facing } = bar;
  const innings = inningsLabel(state.innings_number, state);
  if (layout === "compact") return <Corner bar={bar} innings={innings} />;
  return (
    <Letters className={styles.bar} data-in={entering} style={{ top: layout === "top" ? 44 : 950 }} aria-label="Score">
      {layout === "bottom" && <League state={state} />}
      {play && <InPlay bar={bar} play={play} framed={framed} match={match} innings={innings} top={layout === "top"} />}
      {facing && <Facing bar={bar} facing={facing} />}
      <EndCrests left={left} right={right} />
      {play && <i key={play.runs} className={styles.pulse} />}
    </Letters>
  );
}

/** Which match this is, small in the picture's upper left corner. */
function League({ state }: { state: OverlayElementProps["scoreBug"]["state"] }) {
  const [event, round] = [state.tournament_name?.trim(), roundOf(state)];
  if (!event) return null;
  return (
    <span className={cn(styles.league, styles.arrive)}>
      <Cup size={76} />
      <span className={styles.name} style={{ fontSize: Math.max(20, Math.min(24, 1130 / event.length)) }}>
        {event}{" "}
      </span>
      {round && (
        <>
          <i data-slat="rule" />
          <span className={styles.lab}>{round}</span>
        </>
      )}
      <i data-slat="a" />
      <i data-slat="b" />
    </span>
  );
}

function InPlay({ bar, play, framed, match, innings, top }: { bar: Bar; play: BarPlay; framed: boolean; match: Match | null; innings: string; top: boolean }) {
  const { left, right, line } = bar;
  const plan = framed ? (left.logo ? FRAMED : LETTERED) : BARE;
  const strike = play.batters.findIndex((b) => b?.striker);
  const out = useJust(play.wickets, 5000);
  const photo = (id: string | null | undefined) => (framed ? avatarOf(match, id) : undefined);
  const { b0 } = cellsOf(plan);
  // Its first half says so in the cell beside the score.
  const superOver = innings === "Super over" && play.target !== null;
  return (
    <>
      <Mark on={superOver} left={204} below={top}>
        Super over
      </Mark>
      <Mark on={play.powerplay} left={superOver ? 360 : 204} below={top}>
        Powerplay
      </Mark>
      <Mark on={play.freeHit} live left={framed ? b0 + LEAD + 22 : b0 + 26} below={top}>
        Free hit
      </Mark>
      <Plates plan={plan} framed={framed} left={left} right={right} />
      <Current plan={plan} framed={framed} side={left} strike={strike} />
      <div className={styles.layer} style={{ left: plan.a1 + 11 }}>
        <Info line={line} width={plan.n1 - plan.a1 - 11} quiet={innings} told={left.logo ? undefined : "Target"} out={out} />
      </div>
      {play.batters.map((batter, i) =>
        play.alone && i ? <Alone key="alone" plan={plan} batter={play.batters[0]} /> : <Batter key={i} plan={plan} row={i} batter={batter} side={left} photo={photo(batter?.id)} />,
      )}
      <Score plan={plan} side={left} other={right} play={play} />
      <Bowler plan={plan} side={right} play={play} photo={photo(play.bowler?.id)} />
    </>
  );
}

/** What stays as it is in play: both sides' enamel, the glass between them, the rail. */
function Plates({ plan, framed, left, right }: { plan: Plan; framed: boolean; left: MatchSide; right: MatchSide }) {
  const { a1, seam, n1, cell } = plan;
  const { s0, pitch, b0 } = cellsOf(plan);
  const [a, b] = [paint(left.no)("lamp"), paint(right.no)("lamp")];
  const span = [a1, b0] as const;
  const bowler = framed ? b0 + LEAD : b0;
  return (
    <Art width={1920} height={97} className={styles.sheet}>
      <Lean mid={MID}>
        <Ends left={left} right={right} from={a1} to={b0} />
        <Glass {...GLASS} span={span} x1={a1 - 4} x2={n1} />
        <Glow cx={(a1 + n1) / 2 + 5} cy={FOOT + 6} rx={(n1 - a1) * 0.5} ry={62} box={{ ...GLASS, x1: a1, x2: n1 }} stops={[[0, el("volt"), 0.3], [1, el("volt"), 0]]} />
        <Cast {...GLASS} from={a1 + 6} to={a1 + 42} opacity={0.62} />
        {[s0, s0 + pitch].map((from, i) => {
          const pane = { ...GLASS, x1: from, x2: i ? b0 + 4 : from + cell };
          return (
            <g key={from}>
              <Glass {...pane} span={span} />
              <Slashes {...pane} from={from + cell - 88} colour={el("slash")} opacity={0.45} />
              {framed && <Cast {...GLASS} from={from + LEAD + 2} to={from + LEAD + 22} opacity={0.55} />}
            </g>
          );
        })}
        <Glow cx={b0 - 60} cy={FOOT + 6} rx={cell * 0.62} ry={84} box={{ ...GLASS, x1: s0 + pitch, x2: b0 + 4 }} stops={[[0, el("vio"), 0.5], [1, el("vio"), 0]]} />
        <Cast {...GLASS} from={b0 - 8} to={b0 - 40} opacity={0.55} />
        <Enamel {...PLATE} side={left.no} x1={A0} x2={a1} lamp={a1 - 100} safe={16} streaks={[[seam - 3, 22, 0.13]]} bays={[[A0 - 14, A0 + 104, 0.95]]} seams={[[A0 + 104, 0.45], [seam, 0.75]]} />
        <Slat {...PLATE} x={a1 + 2} width={7} side={left.no} kind="edge" />
        <Slat {...PLATE} x={b0 - 9} width={7} side={right.no} kind="edge" />
        <Enamel {...PLATE} side={right.no} x1={b0} x2={B1} lamp={b0 + 210} safe={9} streaks={[[bowler + 148, 44, 0.05], [bowler + 198, 8, 0.05]]} bays={[[B1 - 96, B1 + 14, 0.95]]} seams={[[B1 - 98, 0.6]]} />
        {framed && <Cast {...PLATE} from={bowler + 2} to={bowler + 22} opacity={0.42} />}
        <Rail x1={A0 - 20} x2={B1 + 20} y={FOOT} light={[[A0, a], [958, a], [962, b], [B1, b]]} />
      </Lean>
      <Flare x={x(a1 - 70, 0)} y={0.6} r={110} strong={0.9} />
      <Flare x={x(bowler + 116, 0)} y={0.6} r={110} strong={0.9} />
    </Art>
  );
}

/** The tile without a photo is the look's own shape: it stands out over the bar, and its top climbs to the right. In it a bat is engraved. */
const SHARD = { left: 1, right: -14 };

/** The light on who is on strike: it slides over to the other one with the strike, and goes out with a wicket. */
function Current({ plan, framed, side, strike }: { plan: Plan; framed: boolean; side: MatchSide; strike: number }) {
  const { cell } = plan;
  const { s0, pitch } = cellsOf(plan);
  const id = useArtId();
  const [x1, x2] = [s0, s0 + cell];
  const c = paint(side.no);
  const foot = (
    <>
      <Glow cx={(x1 + x2) / 2} cy={FOOT + 3} rx={cell * 0.56} ry={8} stops={[[0, el("volt"), 0.4], [1, el("volt"), 0]]} />
      <Lean mid={MID}>
        <Band across x1={x1 - 30} x2={x2 + 30} y1={FOOT + 1} y2={FOOT + 4.5} stops={[[0, el("volt"), 0], [0.12, el("volt")], [0.5, "#fff"], [0.88, el("volt")], [1, el("volt"), 0]]} />
      </Lean>
    </>
  );
  return (
    <div className={styles.current} data-off={strike < 0 || undefined} style={{ transform: `translateX(${Math.max(0, strike) * pitch}px)` }}>
      <Art width={1920} height={97}>
        {foot}
        <Lean mid={MID}>
          {framed ? (
            <>
              <Lit {...PLATE} x1={x1} x2={x2} side={side.no} />
              <Cast {...PLATE} from={x1 + LEAD + 2} to={x1 + LEAD + 22} opacity={0.34} />
            </>
          ) : (
            <>
              <Cast {...GLASS} from={x2} to={x2 + 26} opacity={0.6} />
              <Cast {...GLASS} from={x1} to={x1 - 22} opacity={0.5} />
              <clipPath id={id}>
                <path d={`M${x1} ${SHARD.left}L${x2} ${SHARD.right}V${FOOT}H${x1}Z`} />
              </clipPath>
              <g clipPath={ref(id)}>
                <Lit x1={x1} x2={x2} y1={SHARD.right} y2={FOOT} side={side.no} />
                <g transform={`translate(${x1 + 58} 46) rotate(38) scale(4.6)`} fill={c("tile-ink")} opacity={0.13}>
                  <BatShape />
                </g>
              </g>
              <path d={`M${x1} ${SHARD.left + 1}L${x2} ${SHARD.right + 1}`} stroke="#e4fbff" strokeWidth={2} />
            </>
          )}
        </Lean>
      </Art>
    </div>
  );
}

function Score({ plan, side, other, play }: { plan: Plan; side: MatchSide; other: MatchSide; play: BarPlay }) {
  const { a1, seam } = plan;
  return (
    <div className={cn(styles.layer, styles.waits)} style={{ color: paint(side.no)("on") }}>
      <On x={x(178, 28)} y={WORDS}>
        {side.logo ? (
          <Fit forms={side.code} max={plan.code} min={22} className={styles.name} style={{ width: seam - 184 }} />
        ) : play.target ? (
          <>
            <span className={styles.lab} style={{ fontSize: 19 }}>
              Target
            </span>
            <span className={styles.num} style={{ fontSize: 26, marginLeft: 5 }}>
              <Figures>{play.target}</Figures>
            </span>
          </>
        ) : (
          <Fit forms={`v ${other.code}`} max={plan.code - 3} min={20} className={styles.name} style={{ width: seam - 184 }}>
            {() => (
              <>
                <span className={styles.versus}>v</span> {other.code}
              </>
            )}
          </Fit>
        )}
      </On>
      <On x={x(178, 66)} y={FIGURES}>
        <span className={styles.num} style={{ fontSize: plan.overs, fontWeight: 750 }}>
          <Figures>{play.overs}</Figures>
        </span>
        {play.of !== null && (
          <span className={styles.lab} style={{ fontSize: plan.overs * 0.68, marginLeft: 2 }}>
            /{play.of}
          </span>
        )}
      </On>
      <On x={a1 - 18} y={MID + plan.score * 0.36} from="end">
        <Total max={plan.score} width={a1 - 24 - seam}>
          {scoreText(play.runs, play.wickets)}
        </Total>
      </On>
    </div>
  );
}

/** One of the two who are in. They keep their cells: only the light goes from one to the other. */
function Batter({ plan, row, batter, photo, side }: { plan: Plan; row: number; batter: BatterNow | null; photo: string | null | undefined; side: MatchSide }) {
  const { cell } = plan;
  const { s0, pitch } = cellsOf(plan);
  const lead = photo === undefined ? 0 : LEAD;
  const middle = (lead + cell) / 2 + (lead ? 4 : 0);
  const room = cell - lead - 28;
  const c = paint(side.no);
  return (
    <div className={styles.cell} data-live={batter?.striker || undefined} style={{ left: s0 + row * pitch, width: cell, color: batter?.striker ? c("tile-ink") : undefined }}>
      {batter ? (
        <span key={batter.id ?? batter.name} className={cn(styles.layer, styles.arrive)}>
          <On x={x(middle, 27)} y={WORDS} from="center" width={room}>
            <Fit forms={nameForms(batter.name)} max={plan.name} min={24} className={styles.name} style={{ width: room, textAlign: "center" }} />
          </On>
          <On x={x(middle, 62)} y={FIGURES} from="center">
            {batter.striker && <Bat size={plan.runs / 40} />}
            <span className={styles.num} style={{ fontSize: plan.runs }}>
              <Figures>{batter.runs}</Figures>
            </span>
            <span className={styles.lab} style={{ fontSize: plan.balls, marginLeft: 9, color: batter.striker ? c("tile-quiet") : el("soft") }}>
              <Figures>{batter.balls}</Figures>
            </span>
          </On>
        </span>
      ) : (
        <On x={x(middle, 48)} y={56} from="center">
          <span className={styles.lab} style={{ fontSize: 26, color: el("soft") }}>
            Next batter
          </span>
        </On>
      )}
      {photo !== undefined && <Frame key={photo} person={{ photo, side: side.no }} x1={0} x2={lead} y1={-20} y2={FOOT} rise={12} mid={MID} rim={batter?.striker ? RIM.live : RIM.waits} />}
    </div>
  );
}

/** Beside who bats on alone nobody waits: their own figures stand there. */
function Alone({ plan, batter }: { plan: Plan; batter: BatterNow | null }) {
  const { s0, pitch } = cellsOf(plan);
  const facts = [
    ["Fours", batter?.fours],
    ["Sixes", batter?.sixes],
    ["Rate", batter?.strikeRate],
  ] as const;
  const shown = facts.filter(([, value]) => value !== null && value !== undefined);
  const column = plan.cell / Math.max(1, shown.length);
  return (
    <div className={styles.cell} style={{ left: s0 + pitch, width: plan.cell }}>
      {shown.map(([label, value], i) => (
        <span key={label}>
          <On x={x(column * (i + 0.5), 28)} y={WORDS - 2} from="center">
            <span className={styles.lab} style={{ fontSize: 21, color: el("soft") }}>
              {label}
            </span>
          </On>{" "}
          <On x={x(column * (i + 0.5), 62)} y={FIGURES} from="center">
            <span className={styles.num} style={{ fontSize: 36 }}>
              {value}
            </span>
          </On>{" "}
        </span>
      ))}
    </div>
  );
}

function Bowler({ plan, side, play, photo }: { plan: Plan; side: MatchSide; play: BarPlay; photo: string | null | undefined }) {
  const { b0 } = cellsOf(plan);
  const framed = photo !== undefined;
  const from = b0 + (framed ? LEAD + 20 : 30);
  // Clear of the crest, that leans as they do.
  const end = B1 - 132;
  const { bowler } = play;
  return (
    <div className={styles.layer} style={{ color: paint(side.no)("on") }}>
      <span key={bowler?.id ?? bowler?.name ?? side.no} className={cn(styles.layer, styles.arrive)}>
        <On x={x(from, 28)} y={WORDS}>
          <Fit forms={bowler ? nameForms(bowler.name) : teamForms(side.name, side.code)} max={plan.name} min={24} className={styles.name} style={{ width: end - from - (bowler ? plan.figures * 1.94 + 28 : 0) }} />
        </On>
        {bowler && (
          <>
            <On x={x(end, 28)} y={WORDS} from="end">
              <span className={styles.num} style={{ fontSize: plan.figures }}>
                <Figures>{bowler.figures}</Figures>
              </span>
            </On>
            <On x={x(end, 68)} y={FIGURES} from="end">
              <span className={styles.num} style={{ fontSize: plan.overs - 4, fontWeight: 700 }}>
                <Figures>{bowler.overs}</Figures>
              </span>
            </On>
          </>
        )}
      </span>
      <Gauge left={x(from + 3, 68)} top={55} width={end - from - 66} height={27} play={play} />
      {framed && <Frame key={photo} person={{ photo, side: side.no }} x1={b0} x2={b0 + LEAD} y1={-20} y2={FOOT} rise={12} mid={MID} rim={paint(side.no)("rim")} />}
    </div>
  );
}
