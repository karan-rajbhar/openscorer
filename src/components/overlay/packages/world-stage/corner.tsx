"use client";

/** The score as a block in the corner: the bar's plate, grown, with a window of pearl for who bats and who bowls. */
import { cn } from "~/lib/utils";
import { CANVAS, CORNER, nameForms, SAFE, trayOf, useBar, type BarPlay, type BatterNow, type MatchSide } from "../shared";
import type { OverlayElementProps } from "../types";
import { Between, OPEN, paintFan, Tab } from "./bar";
import { Ball, Bat, Medallion, ToCome, useSide } from "./emblems";
import { Digits, Lit, Name } from "./letters";
import { useMotion, useTurns, useWicket } from "./live";
import { archPath, Art, arched, box, enamel, fill, lacquer, pearl, relief, within, type Pen } from "./paint";
import s from "./stage.module.css";
import { Strip } from "./strip";
import { useTheme, WICKET, type Theme } from "./theme";

const WIDTH = 596;
const HEIGHT = 190;
/** Where the pearl begins and ends. */
const [TOP, FOOT] = [80, 157];
/** One large seal while a side bats; two on the plate where they face each other. */
const SEAL = { x: 72, y: 82, r: 57 } as const;
const PAIR = { x: 52, y: 43, r: 34 } as const;

const SHAPE = { sag: 9, left: 13 } as const;
const edge = arched(0, 0, WIDTH, HEIGHT, SHAPE);
/** Where it stands on the picture, lifted by so many px. */
export const cornerOutline = (lift: number) => archPath(SAFE.x, CANVAS.height - SAFE.y - HEIGHT - lift, WIDTH, HEIGHT, SHAPE)(-1);

const paintOut = (g: Pen, c: Theme) => within(g, edge(4.8), () => enamel(g, [0, FOOT, WIDTH, HEIGHT - FOOT], { ...c, ...WICKET }, 0.5));

function paintCorner(g: Pen, { c, fans }: { c: Theme; fans: ReadonlyArray<Parameters<typeof paintFan>[1]> }): void {
  lacquer(g, edge, [0, 0, WIDTH, TOP + 20], c, () => {
    const window = box(0, TOP, WIDTH, FOOT - TOP);
    fill(g, window, pearl(g, TOP, FOOT - TOP));
    within(g, window, () => relief(g, [0, TOP, WIDTH, FOOT - TOP], { at: [WIDTH + 24, -40], radius: 900, petals: 40, alpha: 0.24, lit: "#ffffff", shade: c.silk }));
    // Two fans stay on the plate: names and scores stand under them.
    within(g, box(0, 0, WIDTH, fans.length > 1 ? TOP : FOOT), () => fans.forEach((fan) => paintFan(g, fan)));
    enamel(g, [0, FOOT, WIDTH, HEIGHT - FOOT], c, 0.5);
  });
}

export function Corner(props: OverlayElementProps["scoreBug"]) {
  const { state } = props;
  const c = useTheme();
  const bar = useBar(props);
  const moves = useMotion();
  const out = useWicket(state);
  const { left, right, play, facing } = bar;
  const [one, two] = [useSide(left.no), useSide(right.no)];
  const fans = play ? [{ ...SEAL, ...one, rings: 3 }] : [{ ...PAIR, ...one }, { ...PAIR, x: WIDTH - PAIR.x, ...two }];
  return (
    <div className={cn(s.look, s.corner, s.block, !moves && s.still)} style={{ left: SAFE.x, bottom: SAFE.y, width: WIDTH, height: HEIGHT, maxWidth: CORNER.width }}>
      <Art at={[-30, -30, WIDTH + 60, HEIGHT + 70]} paint={paintCorner} by={{ c, fans }} />
      {play ? (
        <>
          <Medallion {...SEAL} team={left} />
          <Tab side={left} x={196} y={11} />
          <Score runs={play.runs} wickets={play.wickets} overs={play.overs} of={play.of} />
          <div className={s.cornerBats}>
            {play.batters[0] || play.batters[1] ? (
              play.batters.map((now, i) => (now || !play.alone) && <Batter key={i} now={now} />)
            ) : (
              <Name forms={left.name} max={26} min={19} className={s.wholeRow} />
            )}
          </div>
          <div className={s.cornerBowls}>
            {play.bowler ? (
              <>
                <Name forms={nameForms(play.bowler.name)} max={24} min={19} className={s.bowler} />
                <Digits className={cn(s.figure, s.on)}>{play.bowler.figures}</Digits>
              </>
            ) : (
              <Name forms={right.name} max={24} min={19} className={s.wholeRow} />
            )}
            <Balls {...play} />
          </div>
          {!!(play.freeHit || play.powerplay) && <span className={s.cornerMark}>{play.freeHit ? "Free hit" : "Powerplay"}</span>}
        </>
      ) : (
        <>
          <Emblem side={left} x={PAIR.x} />
          <Emblem side={right} x={WIDTH - PAIR.x} />
          <Between bar={bar} className={s.cornerBetween} />
          <div className={s.cornerSides}>
            <Side side={left} score={facing?.left ?? null} />
            <Side side={right} score={facing?.right ?? null} />
          </div>
        </>
      )}
      <Art at={[0, FOOT, WIDTH, HEIGHT - FOOT]} paint={paintOut} by={c} className={s.wicket} style={out ? OPEN : undefined} />
      <Strip line={bar.line} out={out} className={s.cornerStrip} />
    </div>
  );
}

/** A logo; without one the code, which a crest of this size could not carry. */
const Emblem = ({ side, x }: { side: MatchSide; x: number }) => (side.logo ? <Medallion {...PAIR} x={x} team={side} /> : <Tab side={side} x={x} y={11} />);

function Score({ runs, wickets, overs, of }: { runs: number; wickets: number; overs: string; of: number | null }) {
  const score = `${runs}-${wickets}`;
  const turns = useTurns(score);
  return (
    <div className={s.cornerScore}>
      <span key={turns} className={cn(turns > 0 && s.rolls)}>
        <Lit className={s.score}>{score}</Lit>
      </span>
      <span className={s.side}>
        <small>OVERS</small>
        <span>
          {overs}
          {of !== null && <small>/{of}</small>}
        </span>
      </span>
      {turns > 0 && <i key={`light${turns}`} className={s.sweep} />}
    </div>
  );
}

function Batter({ now }: { now: BatterNow | null }) {
  const turns = useTurns(now?.id ?? now?.name);
  if (!now) return <span className={s.next}>Next batter</span>;
  const on = now.striker && s.on;
  return (
    <>
      <span className={s.mark}>{on && <Bat size={22} />}</span>
      <Name key={turns} forms={nameForms(now.name)} max={24} min={19} className={cn(s.who, on, turns > 0 && s.comes)} />
      <Digits className={cn(s.figure, on)}>{now.runs}</Digits>
      <Digits className={s.quiet}>{now.balls}</Digits>
    </>
  );
}

function Balls({ balls, toCome }: Pick<BarPlay, "balls" | "toCome">) {
  const { shown, size } = trayOf(balls, toCome, { room: 190, size: 27, least: 26, gap: 5, letter: 0.45 });
  return (
    <span className={s.cornerBalls}>
      {shown.map((ball, i) => (
        <Ball key={i} ball={ball} size={size} />
      ))}
      {Array.from({ length: toCome }, (_, i) => (
        <ToCome key={i} size={size} />
      ))}
    </span>
  );
}

function Side({ side, score }: { side: MatchSide; score: string | null }) {
  return (
    <>
      <Name forms={[side.name, side.code]} max={27} min={20} className={s.cornerSide} />
      <Digits className={cn(s.figure, s.on)}>{score ?? ""}</Digits>
    </>
  );
}
