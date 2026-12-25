"use client";

/**
 * The score bar: a ribbon of pearl from edge to edge, in its middle a small
 * stage of navy lacquer with the score, at its ends the medallions of both
 * sides. All of it stands where the drawing has it (`y` from the top of the
 * picture); along the upper edge the same bar stands higher.
 */
import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import { lchOf, nameForms, trayOf, useBar, type Bar, type BarPlay, type BatterNow, type MatchSide } from "../shared";
import type { LayoutMode } from "../../types";
import type { OverlayElementProps } from "../types";
import { Corner, cornerOutline } from "./corner";
import { Ball, Bat, Medallion, ToCome, useSide } from "./emblems";
import { Digits, Lit, Name, Snug } from "./letters";
import { useHot, useMotion, useTurns, useWicket } from "./live";
import { Art, box, clear, enamel, fill, glow, gradient, line, metal, pearl, relief, rimLight, SEAM, SHADE, shadow, silk, smooth, within, type Pen } from "./paint";
import { drawRose, foldInk, runInk } from "./rose";
import s from "./stage.module.css";
import { Strip } from "./strip";
import { inLight, inLightFor, lettersOn, useTheme, WICKET, type Theme } from "./theme";

/** The ribbon's upper edge, its height and its foot; the middle of the plate and half its width. */
const Y = 950;
const H = 90;
const FOOT = Y + H;
const MID = 960;
const HALF = 212;
/** Where the vivid strip begins on the plate. */
const STRIP = 1005;
const ENDS = [96, 1824] as const;
/** What a wipe has uncovered. */
export const OPEN = { clipPath: "inset(0 0 0 0)" } as const;
/** Along the top the ribbon hangs as far from the edge as it stands from the lower one. */
const TOP = 44;
/** `above`: from its place at the foot of the picture to the one at the top. */
export const RIBBON = { y: Y, height: H, above: TOP - Y } as const;

/** The outline of all of it, lifted by so many px: an event card leaves it out of its night. */
export function outlineOf(layout: LayoutMode, lift: number): string {
  if (layout === "compact") return cornerOutline(lift);
  const up = layout === "top" ? TOP - Y : -lift;
  const [head, foot, plateHead] = [Y + up, FOOT + up, 933 + up];
  return `M0 ${head}H60A57 57 0 0 1 132 ${head}H${MID - HALF}L${MID - HALF - 1} ${plateHead + 13}Q${MID} ${plateHead - 9} ${MID + HALF + 1} ${plateHead + 13}L${MID + HALF} ${head}H1788A57 57 0 0 1 1860 ${head}H1920V${foot}H1858A57 57 0 0 1 1790 ${foot}H130A57 57 0 0 1 62 ${foot}H0Z`;
}

export function paintRibbon(g: Pen, c: Theme): void {
  const all = box(-30, Y, 1980, H);
  shadow(g, all, clear(SHADE, 0.38), 12, 8);
  shadow(g, all, clear(SHADE, 0.34), 3, 2);
  fill(g, all, pearl(g, Y, H));
  within(g, all, () => silk(g, [150, Y, 1620, H], [MID, 993], 150, c, (away) => smooth(50, 120, away - HALF) * (1 - smooth(300, 480, away - HALF)) * 0.3));
  roll(g);
  fill(g, box(0, Y, 1920, 2), "#ffffff");
  fill(g, box(0, Y + 2, 1920, 1), "#8d9bc6", 0.38);
  fill(g, box(0, FOOT - 5, 1920, 1), "#ffffff", 0.95);
  // The edge of the row is each side's.
  for (const [x, colour] of [[0, footOf(c.main1, c.trim1)], [MID, footOf(c.main2, c.trim2)]] as const) fill(g, box(x, FOOT - 4, MID, 4), gradient(g, 0, FOOT - 4, 0, FOOT, `${colour} 0%, ${inLight(colour, -0.5)} 100%`));
}

/** A white foot would be none. */
export const footOf = (main: string, trim: string) => (lchOf(main).l > 0.75 && lchOf(trim).l < 0.75 ? trim : main);

/** The light along the ribbon, over everything that lies in it. */
const roll = (g: Pen) => fill(g, box(0, Y, 1920, H), gradient(g, 0, Y, 0, FOOT, "#ffffff38 0%, #ffffff00 30%, #0b144600 62%, #0b144629 100%"));

/** The rose that opens behind the plate: at rest it fades out soon, for a four, a six and a wicket it is all there. */
function paintHot(g: Pen, { c, full }: { c: Theme; full: boolean }): void {
  const ink = runInk(c.lit, c.shade);
  const reach = full ? 112 : 92;
  drawRose(g, {
    x: MID,
    y: 993,
    petals: 36,
    radius: 470,
    from: 1,
    edge: { width: 0.9, alpha: 0.7 },
    paint: ({ far }) => {
      const out = far - HALF + 14;
      if (out < -90 || out > reach - 2) return null;
      return { ink, at: Math.min(1, Math.max(0, 0.1 + (0.74 * out) / 100 + 0.3 * smooth(92, 120, out))), more: 0.1, alpha: 1 - smooth(full ? 56 : 4, reach + 10, out) * 0.88 };
    },
  });
  g.globalCompositeOperation = "source-atop";
  roll(g);
}

/** The fan around a medallion of the radius `r`, in the side's two colours by turns. `names`: to which side of it names stand, where only its innermost petals show. */
export function paintFan(g: Pen, { x, y, r, rings = 4, names = 0, main, trim }: { x: number; y: number; r: number; rings?: number; names?: -1 | 0 | 1; main: string; trim: string }): void {
  const inks = [trim, main].map((colour) => foldInk(inLight(colour, 0.28), inLight(colour, -0.32)));
  drawRose(g, {
    x,
    y,
    petals: 22,
    radius: r * (rings > 3 ? 4.7 : 3.85),
    to: rings,
    edge: { width: 0.9, alpha: 0.7 },
    paint: ({ ring, x: at }) => (ring > 0 && (at - x) * names > 0 ? null : { ink: inks[ring % 2]!, alpha: ring < 2 ? 1 : 0.6 }),
  });
}

function paintRibbonFan(g: Pen, by: Parameters<typeof paintFan>[1]): void {
  paintFan(g, by);
  g.globalCompositeOperation = "source-atop";
  roll(g);
}

const plate = (i: number) => {
  const [a, b, t, d] = [MID - HALF + i, MID + HALF - i, 934 + i, FOOT - i * 0.55];
  return new Path2D(`M${a} ${t + 13}Q${MID} ${t - 9} ${b} ${t + 13}L${b - 26} ${d}H${a + 26}Z`);
};

function paintPlate(g: Pen, c: Theme): void {
  const [x, width] = [MID - HALF, 2 * HALF];
  within(g, box(0, Y, 1920, H), () => shadow(g, plate(-5), "#07083abf", 6, 4));
  shadow(g, plate(-1), clear(SHADE, 0.5), 6, 6);
  fill(g, plate(-1), c.ink, 0.8);
  fill(g, plate(0), metal(g, 934, 106));
  fill(g, plate(2.6), SEAM);
  fill(g, plate(3.6), gradient(g, 0, 934, 0, FOOT, `${c.lacquer1} 0%, ${c.lacquer2} 34%, ${c.lacquer3} 100%`));
  within(g, plate(3.6), () => {
    glow(g, [x, 928, width, 78], c);
    relief(g, [x, 936, width, STRIP - 936], { at: [MID, 1193], radius: 620, petals: 44, alpha: 0.1, lit: c.fold1, shade: c.fold2 });
    enamel(g, [x, STRIP, width, 40], c, 0.5);
    line(g, plate(4.3), rimLight(g, 934, 106), 1.5);
  });
}

/** The strip as a wicket turns it. */
const paintOut = (g: Pen, c: Theme) => within(g, plate(4.6), () => enamel(g, [MID - HALF, STRIP, 2 * HALF, 40], { ...c, ...WICKET }, 0.5));

/** The tab with a side's code: its upper edge is the plate's. */
function paintTab(g: Pen, { width, main, letters }: { width: number; main: string; letters: string }): void {
  const edge = (i: number) => {
    const [a, b, d] = [-width / 2 + i, width / 2 - i, 62 - i];
    return new Path2D(`M${a} ${i + 5}Q0 ${i - 5} ${b} ${i + 5}L${b - 5} ${d}H${a + 5}Z`);
  };
  shadow(g, edge(0), clear(SHADE, 0.5), 3, 2.5);
  fill(g, edge(-0.8), "#0b1446", 0.75);
  fill(g, edge(0), metal(g, 0, 62));
  fill(g, edge(2), SEAM, 0.8);
  const [light, dark] = [inLightFor(main, 0.24, letters), inLightFor(main, -0.4, letters)];
  fill(g, edge(2.8), gradient(g, 0, 0, 0, 62, `${light} 0%, ${main} 46%, ${dark} 100%`));
  within(g, edge(2.8), () => {
    relief(g, [-width / 2, 0, width, 62], { at: [0, 130], radius: 240, petals: 34, alpha: 0.12, lit: "#ffffff", shade: "#02041c" });
    line(g, edge(3.6), "#ffffff", 1.4, 0.4);
  });
}

/** `x`: its middle; `y`: its top. */
export function Tab({ side, x, y }: { side: MatchSide; x: number; y: number }) {
  const { main, trim } = useSide(side.no);
  const letters = lettersOn(main, trim);
  const width = side.code.length > 3 ? 86 : 74;
  return (
    <span className={s.lands} style={{ position: "absolute", left: x, top: y }}>
      <Art at={[-width / 2 - 8, -10, width + 16, 82]} paint={paintTab} by={{ width, main, letters }} />
      <Name forms={side.code.toUpperCase()} max={30} min={19} className={s.code} style={{ left: -width / 2 + 8, width: width - 16, color: letters }} />
    </span>
  );
}

function Fan({ side, x }: { side: MatchSide; x: number }) {
  return (
    <span className={s.opens} style={{ transformOrigin: `${x}px 993px` }}>
      <Art at={[x - 144, 993 - 144, 288, 288]} paint={paintRibbonFan} by={{ x, y: 993, r: 56, ...useSide(side.no) }} />
    </span>
  );
}

/** A small tab of enamel on the ribbon's edge beside the plate: a free hit, the powerplay. Along the top it hangs below. */
function paintMark(g: Pen, { width, c, up }: { width: number; c: Theme; up: boolean }): void {
  const edge = (i: number) => (up ? new Path2D(`M${i} 28V${i + 9}Q${i} ${i} ${9 + i} ${i}H${width - 9 - i}Q${width - i} ${i} ${width - i} ${i + 9}V28Z`) : new Path2D(`M${i} 0V${19 - i}Q${i} ${28 - i} ${9 + i} ${28 - i}H${width - 9 - i}Q${width - i} ${28 - i} ${width - i} ${19 - i}V0Z`));
  shadow(g, edge(0), clear(SHADE, 0.5), 3, up ? 0 : 2.5);
  fill(g, edge(0), metal(g, 0, 28));
  within(g, edge(1.6), () => enamel(g, [0, 0, width, 28], c, 0.5));
}

function Mark({ text, side, layout }: { text: string | false; side: "left" | "right"; layout: "bottom" | "top" }) {
  const c = useTheme();
  if (!text) return null;
  const width = text.length > 8 ? 116 : 88;
  const up = layout === "bottom";
  return (
    <span className={cn(s.markTab, up ? s.popsUp : s.popsDown)} style={{ left: side === "left" ? MID - HALF - width - 6 : MID + HALF + 6, top: up ? Y - 25 : FOOT - 3, width }}>
      <Art at={[-6, -6, width + 12, 40]} paint={paintMark} by={{ width, c, up }} />
      <span className={s.markText}>{text}</span>
    </span>
  );
}

export const ScoreBug = (props: OverlayElementProps["scoreBug"]) => (props.layout === "compact" ? <Corner {...props} /> : <Ribbon {...props} layout={props.layout} />);

function Ribbon(props: OverlayElementProps["scoreBug"] & { layout: "bottom" | "top" }) {
  const { state, layout } = props;
  const c = useTheme();
  const bar = useBar(props);
  const moves = useMotion();
  const { left, right, play, facing } = bar;
  const out = useWicket(state);
  const hot = useHot(state);
  return (
    <div className={cn(s.look, s.bar, layout === "top" && s.above, !moves && s.still)} style={{ top: layout === "top" ? TOP - Y : 0 }}>
      <span className={s.runsOut}>
        <Art at={[0, Y - 30, 1920, H + 80]} paint={paintRibbon} by={c} />
      </span>
      <span className={s.petals}>
        <span className={s.opens}>
          <Art at={[MID - 340, 993 - 340, 680, 680]} paint={paintHot} by={{ c, full: false }} />
        </span>
        {hot > 0 && (
          <span key={hot} className={s.blooms}>
            <Art at={[MID - 340, 993 - 340, 680, 680]} paint={paintHot} by={{ c, full: true }} />
          </span>
        )}
        <Fan side={left} x={ENDS[0]} />
        <Fan side={right} x={ENDS[1]} />
      </span>
      <Mark text={!!play?.powerplay && "POWERPLAY"} side="left" layout={layout} />
      <Mark text={!!play?.freeHit && "FREE HIT"} side="right" layout={layout} />
      <span className={s.rises}>
        <Art at={[MID - HALF - 30, 910, 2 * HALF + 60, 170]} paint={paintPlate} by={c} />
        {play ? <Score play={play} rate={state.current_run_rate} /> : <Between bar={bar} />}
        <Art at={[MID - HALF, STRIP, 2 * HALF, 36]} paint={paintOut} by={c} className={s.wicket} style={out ? OPEN : undefined} />
        <Strip line={bar.line} out={out} hide={play ? "Run rate" : null} />
      </span>
      <Medallion x={ENDS[0]} y={994} r={56} team={left} className={s.lands} />
      <Medallion x={ENDS[1]} y={994} r={56} team={right} className={s.lands} />
      <Tab side={left} x={238} y={Y + 15} />
      <Tab side={right} x={1682} y={Y + 15} />
      <div className={s.appears}>
        {play && (play.batters[0] || play.batters[1]) ? <Batters play={play} /> : <Team side={left} score={facing?.left ?? null} end="left" />}
        {play && (play.bowler || play.balls.length > 0) ? <Bowling play={play} /> : <Team side={right} score={facing?.right ?? null} end="right" />}
      </div>
    </div>
  );
}

/** The target or the run rate, the score, the overs. */
function Score({ play, rate }: { play: BarPlay; rate: number | null | undefined }) {
  const score = `${play.runs}-${play.wickets}`;
  const turns = useTurns(score);
  return (
    <div className={s.plate}>
      <span className={s.side}>
        <small>{play.target === null ? "RUN RATE" : "TARGET"}</small>
        <span>{play.target ?? (rate ?? 0).toFixed(2)}</span>
      </span>
      <span key={turns} className={cn(turns > 0 && s.rolls)}>
        <Lit className={s.score}>{score}</Lit>
      </span>
      <span className={s.side}>
        <small>OVERS</small>
        <span>
          {play.overs}
          {play.of !== null && <small>/{play.of}</small>}
        </span>
      </span>
      {turns > 0 && <i key={`light${turns}`} className={s.sweep} />}
    </div>
  );
}

/** Where no ball is in play: "v", what is needed, who won and by how much. */
export function Between({ bar, className = s.between }: { bar: Bar; className?: string }) {
  const said = bar.facing?.middle ?? [];
  const [who, how] = said[0]?.match(/^(.+?) (won\b.*)$/i)?.slice(1) ?? [];
  const code = said.at(-1)?.match(/^(.+?) won\b/i)?.[1];
  return (
    <div className={className}>
      {said[0] === "v" ? (
        <Lit className={s.versus}>v</Lit>
      ) : who && how ? (
        <>
          <Name forms={[...new Set([who, code ?? who])]} max={25} min={22} className={s.winner} />
          <Name forms={how} max={32} min={22} className={s.how} />
        </>
      ) : (
        <Name forms={said} max={32} min={22} counts className={s.how} />
      )}
    </div>
  );
}

/** A side's name on two lines, its last word large; what it made at the inner end. */
function Team({ side, score, end }: { side: MatchSide; score: string | null; end: "left" | "right" }) {
  const lines = linesOf(side.name, score ? 20 : 30);
  const made = score && <Name forms={score} max={42} min={24} className={s.made} style={{ width: Math.min(170, 26 + score.length * 23) }} />;
  return (
    <div className={cn(s.team, end === "right" && s.far)}>
      <span className={s.teamName}>
        {lines ? (
          <>
            <Name forms={lines[0]} max={23} min={19} className={s.first} />
            <Name forms={lines[1]} max={39} min={20} className={s.last} />
          </>
        ) : (
          <Name forms={[side.name, side.code]} max={37} min={23} className={s.last} />
        )}
      </span>
      {made}
    </div>
  );
}

/** "Riverside" over "Rangers"; a long name is cut in the middle. Null: it has one word, or is too long for two lines of `most` letters. */
export function linesOf(name: string, most: number): [string, string] | null {
  const words = name.trim().split(/\s+/);
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")] as [string, string]);
  const longer = ([a, b]: [string, string]) => Math.max(a.length, b.length);
  const last = cuts.at(-1);
  if (!last) return null;
  const best = longer(last) <= 18 ? last : cuts.reduce((x, y) => (longer(y) < longer(x) ? y : x));
  return longer(best) <= most ? best : null;
}

function Batters({ play }: { play: BarPlay }) {
  const [one, two] = play.batters;
  if (play.alone) {
    return (
      <div className={cn(s.pair, s.alone)}>
        <Batter now={one ?? two} />
      </div>
    );
  }
  return (
    <div className={s.pair}>
      <Batter now={one} />
      <span className={s.rule} />
      <Batter now={two} />
    </div>
  );
}

function Batter({ now }: { now: BatterNow | null }) {
  const turns = useTurns(now?.id ?? now?.name);
  const comes = turns > 0 && s.comes;
  if (!now) return <span className={s.next}>Next batter</span>;
  const on = now.striker && s.on;
  return (
    <>
      <span className={s.mark}>{on && <Bat size={26} />}</span>
      <Snug key={turns} forms={nameForms(now.name)} max={29} min={23} className={cn(s.who, on, comes)} />
      <Digits className={cn(s.figure, on)}>{now.runs}</Digits>
      <Digits className={s.quiet}>{now.balls}</Digits>
    </>
  );
}

/** Who bowls, and this over's balls: from the seventh on they have the row to themselves. */
function Bowling({ play: { bowler, balls, toCome } }: { play: BarPlay }) {
  const many = balls.length + toCome > 6;
  const { shown, size } = trayOf(balls, toCome, { room: many ? 344 : 232, size: 29, least: 26, gap: 7, letter: 0.45 });
  return (
    <div className={s.bowling}>
      {bowler ? (
        <>
          <Name forms={nameForms(bowler.name)} max={29} min={23} className={s.bowler} />
          <Digits className={cn(s.figure, s.on)}>{bowler.figures}</Digits>
          <Digits className={s.quiet}>{bowler.overs}</Digits>
        </>
      ) : (
        <span className={s.next}>Next bowler</span>
      )}
      <span className={s.rule} />
      <Tray label={!many && "THIS OVER"}>
        {shown.map((ball, i) => (
          <Ball key={i} ball={ball} size={size} />
        ))}
        {Array.from({ length: toCome }, (_, i) => (
          <ToCome key={i} size={size} />
        ))}
      </Tray>
    </div>
  );
}

const Tray = ({ label, children }: { label: string | false; children: ReactNode }) => (
  <span className={s.over}>
    {label && <span className={s.label}>{label}</span>}
    <span className={s.tray}>{children}</span>
  </span>
);
