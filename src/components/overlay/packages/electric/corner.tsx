"use client";

/** The score as a block in the lower left corner: the bar's plates, two rows of them. */

import { cn } from "~/lib/utils";
import type { Bar, BarPlay } from "../shared/bar";
import type { BatterNow } from "../shared/derive";
import { Fit, nameForms, teamForms } from "../shared/fit";
import { scoreText, type MatchSide } from "../shared/marks";
import { Bat, FOOT, Gauge, Mark, Total, useEntry } from "./bar-parts";
import { el, paint } from "./colour";
import { Crest } from "./crest";
import styles from "./electric.module.css";
import { Info, useJust, usePage } from "./info-cell";
import { Figures, Letters, On, Rows, Words } from "./letters";
import { Art, at, Band, Cast, Enamel, Flare, Glass, Lean, LEAN, Lit, Rail, Shadow, Slat } from "./material";

/** In px of its own: the ends of its plates, the joint between them, and the height at which an x counts. */
const [A0, A1, B0, B1] = [46, 320, 331, 556];
const MID = 96;
const x = (px: number, y: number) => at(px, y, MID);
/** The lower row, one batter's half of it, and the foot. */
const LOW = 97;
const HALF = 46;
const END = LOW + FOOT;

export function Corner({ bar, innings }: { bar: Bar; innings: string }) {
  const { left, right, play, facing } = bar;
  const entering = useEntry();
  return (
    <Letters className={styles.corner} data-in={entering} aria-label="Score">
      {play && <InPlay bar={bar} play={play} innings={innings} />}
      {facing && <Facing bar={bar} facing={facing} />}
      {play && <Crest team={left} size={104} style={{ position: "absolute", left: 46, top: -8 }} />}
      {facing && [left, right].map((side, i) => <Crest key={side.no} team={side} size={50} style={{ position: "absolute", left: x(52, 26 + i * 54), top: 1 + i * 54 }} />)}
    </Letters>
  );
}

const Ends = ({ left, right, foot, joint = A1 }: { left: MatchSide; right: MatchSide; foot: number; joint?: number }) => (
  <>
    <Shadow x1={A0 - 18} x2={B1 + 18} y1={10} y2={foot + 7} blur={7} opacity={0.5} />
    <Slat y1={0} y2={foot} x={A0 - 20} width={5} side={left.no} kind="edge" />
    <Slat y1={0} y2={foot} x={A0 - 12} width={9} side={left.no} />
    <Slat y1={0} y2={foot} x={B1 + 3} width={9} side={right.no} />
    <Slat y1={0} y2={foot} x={B1 + 15} width={5} side={right.no} kind="edge" />
    <rect x={A0} width={B1 - A0} height={foot} fill={el("rail")} />
    <Rail x1={A0 - 20} x2={B1 + 20} y={foot} light={[[A0, paint(left.no)("lamp")], [joint, paint(left.no)("lamp")], [joint + 4, paint(right.no)("lamp")], [B1, paint(right.no)("lamp")]]} />
  </>
);

function InPlay({ bar, play, innings }: { bar: Bar; play: BarPlay; innings: string }) {
  const { left, right, line } = bar;
  const strike = play.batters.findIndex((b) => b?.striker);
  const out = useJust(play.wickets, 5000);
  const superOver = innings === "Super over" && play.target !== null;
  // The cell beside the score and the marks count from the bar's own height.
  const shift = LEAN * (MID - 46);
  return (
    <>
      <div className={styles.layer} style={{ left: shift }}>
        <Mark on={superOver} left={140} below={false}>
          Super over
        </Mark>
        <Mark on={play.powerplay} left={superOver ? 292 : 140} below={false}>
          Powerplay
        </Mark>
        <Mark on={play.freeHit} live left={superOver ? 440 : 292} below={false}>
          Free hit
        </Mark>
      </div>
      <Art width={600} height={END + 5} className={styles.sheet}>
        <Lean mid={MID}>
          <Ends left={left} right={right} foot={END} />
          <Enamel side={left.no} x1={A0} x2={A1} y1={0} y2={FOOT} lamp={A1 - 90} safe={12} bays={[[A0, A0 + 92, 0.9]]} seams={[[A0 + 92, 0.5]]} />
          <Slat y1={0} y2={FOOT} x={A1 + 2} width={6} side={left.no} kind="edge" />
          <Glass x1={B0} x2={B1} y1={4} y2={FOOT} />
          <Cast from={A1 + 8} to={A1 + 44} y1={4} y2={FOOT} opacity={0.6} />
          <Glass x1={A0} x2={A1} y1={LOW} y2={END} />
          <Cast from={A1} to={A1 - 26} y1={LOW} y2={END} opacity={0.5} />
          <Slat y1={LOW} y2={END} x={A1 + 2} width={6} side={right.no} kind="edge" />
          <Enamel side={right.no} x1={B0 - 1} x2={B1} y1={LOW} y2={END} lamp={B0 + 100} safe={10} />
        </Lean>
        <Flare x={x(A1 - 80, 0)} y={0.6} r={90} strong={0.8} />
      </Art>
      <div className={styles.current} data-off={strike < 0 || undefined} style={{ transform: strike > 0 ? `translate(${-LEAN * HALF}px, ${HALF}px)` : "none" }}>
        <Art width={600} height={END + 5}>
          <Lean mid={MID}>
            <Lit side={left.no} x1={A0} x2={A1} y1={LOW} y2={LOW + HALF} reach={60} />
          </Lean>
        </Art>
      </div>
      <div className={styles.layer} style={{ left: B0 + shift }}>
        <Info line={line} width={B1 - B0} quiet={innings} out={out} />
      </div>
      <div className={cn(styles.layer, styles.waits)} style={{ color: paint(left.no)("on") }}>
        <On x={x(A1 - 14, 36)} y={52} from="end">
          <Total max={58} width={A1 - A0 - 114}>
            {scoreText(play.runs, play.wickets)}
          </Total>
        </On>
        <On x={x(A1 - 16, 70)} y={82} from="end">
          {left.logo && (
            <span className={styles.name} style={{ fontSize: 24, marginRight: 12 }}>
              {left.code}
            </span>
          )}
          <span className={styles.num} style={{ fontSize: 27, fontWeight: 750 }}>
            <Figures>{play.overs}</Figures>
          </span>
          {play.of !== null && (
            <span className={styles.lab} style={{ fontSize: 20, marginLeft: 2 }}>
              /{play.of}
            </span>
          )}
        </On>
      </div>
      {play.batters.map((batter, i) => (play.alone && i ? <Alone key="alone" batter={play.batters[0]} /> : <Batter key={i} row={i} batter={batter} side={left} />))}
      <Bowler side={right} play={play} />
    </>
  );
}

function Batter({ row, batter, side }: { row: number; batter: BatterNow | null; side: MatchSide }) {
  const y = LOW + row * HALF + 32;
  const c = paint(side.no);
  const room = batter ? 205 - `${batter.runs}`.length * 17 - (batter.striker ? 26 : 0) : 200;
  return (
    <div key={batter?.id ?? "next"} className={cn(styles.cell, styles.arrive)} data-live={batter?.striker || undefined} style={{ width: "100%", color: batter?.striker ? c("tile-ink") : undefined }}>
      <On x={x(A0 + 16, y - 9)} y={y}>
        <Fit forms={batter ? nameForms(batter.name) : "Next batter"} max={batter ? 25 : 22} min={19} className={batter ? styles.name : styles.lab} style={{ width: room, color: batter ? undefined : el("soft") }} />
      </On>
      {batter && (
        <>
          <On x={x(A1 - 50, y - 9)} y={y + 1} from="end">
            {batter.striker && <Bat size={0.8} />}
            <span className={styles.num} style={{ fontSize: 31 }}>
              <Figures>{batter.runs}</Figures>
            </span>
          </On>
          <On x={x(A1 - 12, y - 9)} y={y + 1} from="end">
            <span className={styles.lab} style={{ fontSize: 21, color: batter.striker ? c("tile-quiet") : el("soft") }}>
              <Figures>{batter.balls}</Figures>
            </span>
          </On>
        </>
      )}
    </div>
  );
}

/** Nobody waits below who bats on alone: how they made their runs stands there. */
const Alone = ({ batter }: { batter: BatterNow | null }) => (
  <On x={x(A0 + 16, LOW + HALF + 23)} y={LOW + HALF + 32}>
    <span className={styles.lab} style={{ fontSize: 22, color: el("soft") }}>
      {batter?.fours !== null && <>Fours {batter?.fours} </>}
      {batter?.sixes !== null && <> Sixes {batter?.sixes}</>}
    </span>
  </On>
);

function Bowler({ side, play }: { side: MatchSide; play: BarPlay }) {
  const { bowler } = play;
  const figures = bowler && bowler.figures.length > 4 ? 25 : 30;
  return (
    <div className={styles.layer} style={{ color: paint(side.no)("on") }}>
      <On x={x(B0 + 14, LOW + 25)} y={LOW + 34}>
        <Fit forms={bowler ? nameForms(bowler.name) : teamForms(side.name, side.code)} max={25} min={19} className={styles.name} style={{ width: B1 - B0 - 26 - (bowler ? bowler.figures.length * figures * 0.54 + 8 : 0) }} />
      </On>
      {bowler && (
        <On x={x(B1 - 12, LOW + 25)} y={LOW + 34} from="end">
          <span className={styles.num} style={{ fontSize: figures }}>
            <Figures>{bowler.figures}</Figures>
          </span>
        </On>
      )}
      <Gauge left={x(B0 + 18, LOW + 67)} top={LOW + 54} width={B1 - B0 - 36} height={26} play={play} />
    </div>
  );
}

/** Before the match, between two innings and after it: the sides under each other, and under them what it is about. */
function Facing({ bar, facing }: { bar: Bar; facing: NonNullable<Bar["facing"]> }) {
  const { left, right } = bar;
  const page = usePage(bar.line);
  const [one, two] = [54, 108];
  const said = bar.phase === "pre" ? null : facing.middle;
  const fact = page?.facts[0];
  const words = fact ? [`${fact.label} ${fact.value}`] : (page?.words ?? []);
  const line = words[0] === said?.[0] ? [] : words;
  const room = B1 - A0 - 40;
  return (
    <>
      <Art width={600} height={END + 5} className={styles.sheet}>
        <Lean mid={MID}>
          <Ends left={left} right={right} foot={END} joint={(A0 + B1) / 2} />
          {[left, right].map((side, i) => (
            <Enamel key={side.no} side={side.no} x1={A0} x2={B1} y1={i * one} y2={i * one + 51} lamp={B1 - 150} safe={7} bays={[[A0, A0 + 56, 0.8]]} />
          ))}
          <Glass x1={A0} x2={B1} y1={two} y2={END} />
          <Band across x1={A0} x2={B1} y1={END + 1} y2={END + 4.5} stops={[[0, el("volt"), 0], [0.5, el("volt")], [1, el("volt"), 0]]} />
        </Lean>
      </Art>
      {[left, right].map((side, i) => {
        const made = i ? facing.right : facing.left;
        return (
          <div key={side.no} className={styles.layer} style={{ color: paint(side.no)("on") }}>
            <On x={x(A0 + 72, i * one + 26)} y={i * one + 37}>
              <Fit forms={teamForms(side.name, side.code)} max={31} min={24} className={styles.head} style={{ width: room - 60 - (made ? 150 : 0) }} />
            </On>{" "}
            {made && (
              <On x={x(B1 - 18, i * one + 26)} y={i * one + 39} from="end">
                <Fit forms={made} max={38} min={24} className={styles.total} style={{ width: 142, textAlign: "right" }} />
              </On>
            )}{" "}
          </div>
        );
      })}
      <div className={styles.layer} style={{ color: el("ink") }}>
        {said && (
          <On x={x(A0 + 20, line.length ? 134 : 149)} y={line.length ? 143 : 159}>
            <Fit forms={said} max={30} min={22} className={styles.head} style={{ width: room, color: bar.phase === "break" ? el("volt-ink") : undefined }}>
              {(form) => <Words text={said[form]!} />}
            </Fit>
          </On>
        )}{" "}
        {!!line.length && (
          <span key={page!.id} className={styles.layer} style={{ color: el("soft") }}>
            {said ? (
              <On x={x(A0 + 20, 167)} y={174}>
                <Fit forms={line} max={22} min={19} className={styles.lab} style={{ width: room }} />
              </On>
            ) : (
              <span className={styles.layer} style={{ left: x(A0 + 20, 148), top: two + 4 }}>
                <Rows left forms={line} width={room} height={72} max={27} min={19} most={2} className={styles.lab} />
              </span>
            )}
          </span>
        )}
      </div>
    </>
  );
}
