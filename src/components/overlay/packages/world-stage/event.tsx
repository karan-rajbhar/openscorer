"use client";

/**
 * The event cards. A six, a wicket and a milestone have the picture: night
 * falls, the rose blooms, cast letters stand on a stage with whose moment it
 * is. A four, which comes some 25 times in a match, and a free hit are a band
 * over the bar. The bar is never covered.
 */
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "~/lib/utils";
import type { LayoutMode } from "../../types";
import type { TeamMark } from "../parts";
import { ballsPerOverOf, economyText, momentOf, strikeRateText, teamMarks, TICKER, type Moment } from "../shared";
import type { OverlayElementProps, StingKind } from "../types";
import { linesOf, outlineOf } from "./bar";
import { drawBloom, drawNear, drawNight, type Bloom } from "./bloom";
import { Cast } from "./cast";
import { Medallion } from "./emblems";
import e from "./event.module.css";
import { Digits, Name } from "./letters";
import { useMotion } from "./live";
import { Art, arched, box, clear, enamel, fill, lacquer, radial, SHADE, shadow, within, type Pen, type Place } from "./paint";
import s from "./stage.module.css";
import { useTheme, WICKET, type Theme } from "./theme";
import { useWindow, Window } from "./window";

/** What stands for the word, larger than any word could. */
const FIGURE: Partial<Record<StingKind, string>> = { six: "6", fifty: "50", hundred: "100" };
/** The composition is drawn for a bar at the foot: over the corner it stands higher, under a bar at the top lower. */
const DOWN: Record<LayoutMode, number> = { bottom: 0, compact: -46, top: 96 };
const ALL: Place = [0, 0, 1920, 1080];

export const Sting = (props: OverlayElementProps["sting"]) => (props.kind === "four" || props.kind === "free_hit" ? <Band {...props} /> : <Scene {...props} />);

const said = ({ word, usual }: Moment, kind: StingKind): string[] => {
  const figure = usual ? FIGURE[kind] : undefined;
  return figure ? [figure] : (linesOf(word, 99) ?? [word]).map((line) => line.toUpperCase());
};

/** The bar stays in sight: what lies behind an event leaves it out, wherever it stands just now. */
function useAroundBar(layout: LayoutMode): RefObject<HTMLDivElement | null> {
  const behind = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const stage = behind.current?.closest("[data-element]")?.parentElement;
    const bar = stage?.querySelector('[data-element="scoreBug"]');
    if (!behind.current || !stage || !bar) return;
    const [all, at] = [stage.getBoundingClientRect(), bar.getBoundingClientRect()];
    const lift = Math.round(((all.top - at.top) * 1080) / all.height);
    const text = stage.querySelector('[data-element="ticker"]') ? `M0 ${1080 - TICKER.height}H1920V1080H0Z` : "";
    behind.current.dataset.bar = layout;
    behind.current.style.clipPath = `path(evenodd, "M0 0H1920V1080H0Z${outlineOf(layout, lift)}${text}")`;
  }, [layout]);
  return behind;
}

/* ---- the whole picture ---- */

/** Where the photo or the medallion stands, and the stage beside it. */
const MARK = 387;
const STAGE = { left: 470, right: 1740, top: 716, height: 120, step: 58 };

interface Burst {
  bloom: Bloom;
  /** How the light behind it falls. */
  light: { x: number; y: number; reach: number; run: string };
  rays: boolean;
  near: Parameters<typeof drawNear>[1];
}

/** `x`, `y`: the middle of the letters, behind which it opens. */
function burstOf(kind: StingKind, c: Theme, x: number, y: number): Burst {
  const light = { x, y, reach: 1000, run: `${clear(c.blaze1, 0.85)} 0%, ${clear(c.blaze2, 0.5)} 45%, ${clear(c.blaze2, 0)} 100%` };
  if (kind === "wicket") {
    return {
      bloom: { x: MARK, y: 636, petals: 34, radius: 1330, loose: 330, to: 1300, fly: 210, fall: 420, turn: 2.6, shrink: 0.66, thin: 0.85, lit: WICKET.lit, shade: WICKET.shade },
      light: { x: 430, y: 600, reach: 1300, run: "#e0204fcc 0%, #7a0f5b9e 45%, #0b135600 100%" },
      rays: false,
      near: [[1770, 250, 260, 118, 58, 0.3], [1846, 640, 300, 130, 112, 0.82]],
    };
  }
  const bloom: Bloom = { x, y, petals: 34, radius: 1420, loose: 300, to: 1240, fly: 260, turn: 1.9, shrink: 0.66, thin: 0.5, lit: c.lit, shade: c.shade };
  // Fifty and three wickets are on the way to something: half a bloom.
  if (kind === "fifty" || kind === "three_for") return { bloom: { ...bloom, loose: 330, to: 860, fly: 150, thin: 0.8 }, light, rays: false, near: [] };
  return { bloom, light, rays: true, near: [[118, 792, 330, 150, 152, 0.7], [1822, 700, 300, 132, 24, 0.92], [1610, 60, 260, 120, -44, 0.98], [330, 86, 300, 128, -138, 0.62]] };
}

const paintGround = (g: Pen, { c, light, rays }: Omit<Burst, "bloom" | "near"> & { c: Theme }) => drawNight(g, c, light, rays);
function paintRings(g: Pen, { bloom, rings, bright, place }: { bloom: Bloom; rings: readonly [number, number]; bright: boolean; place: Place }): void {
  drawBloom(g, bloom, rings, place);
  // The light in its middle.
  if (bright) fill(g, box(...place), radial(g, bloom.x, bloom.y, 540, "#ffffffb8 0%, #ffe3c866 45%, #ff8fc000 100%"));
}
const paintNear = (g: Pen, { near, bloom }: Pick<Burst, "near" | "bloom">) => drawNear(g, near, bloom);

function Scene(props: OverlayElementProps["sting"]) {
  const { state, kind, layout } = props;
  const c = useTheme();
  const moves = useMotion();
  const behind = useAroundBar(layout);
  const moment = momentOf(props);
  const { person } = moment;
  const photo = useWindow(person?.photo);
  const team = (state ? teamMarks(state) : []).find(({ no }) => no === person?.side) ?? null;
  const lines = said(moment, kind);
  // A single 6 stands in the middle of the picture, all else beside whose moment it is.
  const beside = !!person && lines[0] !== "6";
  const middle = beside ? 1164 : 960;
  const { bloom, light, rays, near } = burstOf(kind, c, middle, /^\d+$/.test(lines[0]!) ? 400 : lines.length > 1 ? 436 : 530);
  const down = DOWN[layout];
  const wicket = kind === "wicket";
  const place: Place = [0, -down, 1920, 1080];
  // The inner rose grows from a bud: all of it is on its canvas, no edge of which may be seen on the way.
  const bud: Place = [bloom.x - 560, bloom.y - 560, 1120, 1120];
  const from = { transformOrigin: `${bloom.x}px ${bloom.y + down}px` };
  return (
    <div className={cn(s.look, e.event, !moves && s.still)}>
      <span className="sr-only">{moment.word}</span>
      <div ref={behind} className={e.behind}>
        <Art at={ALL} paint={paintGround} by={{ c, light, rays }} className={e.falls} />
        <div style={{ transform: `translateY(${down}px)` }}>
          {([[6, 14], [3, 5]] as const).map((rings, i) => (
            <Art key={i} at={place} paint={paintRings} by={{ bloom, rings, bright: false, place }} className={cn(wicket ? e.breaks : e.bursts, i === 0 && e.later)} style={from} />
          ))}
          <Art at={bud} paint={paintRings} by={{ bloom, rings: [0, 2], bright: !wicket, place: bud }} className={wicket ? e.breaks : e.opensUp} />
          {near.length > 0 && <Art at={place} paint={paintNear} by={{ near, bloom }} className={cn(e.bursts, e.later)} style={from} />}
        </div>
        <span className={cn(e.under, e.falls)} />
      </div>
      <div style={{ transform: `translateY(${down}px)` }}>
        <Cast lines={lines} x={middle} y={lines[0] === "6" ? 702 : 656} width={beside ? 1070 : person ? 700 : 1500} height={lines[0] === "6" ? 594 : 470} deep={lines[0] === "6" ? 34 : 24} className={wicket ? e.drops : e.lands} />
        {person ? (
          <>
            <Stand {...STAGE} className={e.stand} />
            <div className={e.row} style={{ left: photo ? 624 : 588, width: (photo ? 1526 : 1684) - (photo ? 624 : 588), top: STAGE.top + 1 }}>
              <Name forms={person.name} max={76} min={44} className={e.who} />
              <Figure moment={moment} />
            </div>
            <div className={e.stepRow} style={{ left: photo ? 624 : 588, width: (photo ? 1526 : 1684) - (photo ? 624 : 588), top: STAGE.top + STAGE.height - 6 }}>
              <Told moment={moment} team={team} />
              <Rate {...props} />
            </div>
            {photo ? <Window {...photo} x={MARK - 207} y={424} width={414} height={464} className={e.mark} /> : team && <Medallion x={MARK} y={718} r={172} team={team} className={e.mark} />}
            {photo && team && <Medallion x={STAGE.right - 104} y={778} r={76} team={team} className={e.seal} />}
          </>
        ) : (
          moment.line.length > 0 && (
            <>
              <Stand left={360} right={1560} top={716} height={120} step={0} className={e.stand} />
              <Name forms={moment.line} max={54} min={30} className={cn(e.row, e.alone)} style={{ left: 430, width: 1060, top: 717 }} />
            </>
          )
        )}
      </div>
    </div>
  );
}

/** What it is about: lacquer with an arched front, and under it a step of vivid enamel. */
function paintStand(g: Pen, { c, left, right, top, height, step }: { c: Theme; left: number; right: number; top: number; height: number; step: number }): void {
  if (step) {
    const [y, foot] = [top + height - 6, top + height - 6 + step];
    const shape = new Path2D(`M${left} ${y}H${right - 25}L${right - 38} ${foot}H${left}Z`);
    shadow(g, shape, clear(SHADE, 0.7), 12, 12);
    within(g, shape, () => enamel(g, [left, y, right - left, step], c, 0.4));
  }
  lacquer(g, arched(left, top, right - left, height, { sag: 16, left: step ? 0 : 27, right: 27 }), [left, top, right - left, height], c);
}

function Stand({ className, ...by }: { left: number; right: number; top: number; height: number; step: number; className?: string }) {
  const c = useTheme();
  const { left, right, top, height, step } = by;
  return <Art at={[left - 40, top - 40, right - left + 80, height + step + 100]} paint={paintStand} by={{ ...by, c }} className={className} />;
}

/** "34" and beside it, small, "28" over "balls". */
function Figure({ moment: { figure } }: { moment: Moment }) {
  if (!figure) return null;
  const [many, ...of] = figure.note?.split(" ") ?? [];
  return (
    <span className={e.figure}>
      <Digits>{figure.value}</Digits>
      {many && (
        <span className={e.of}>
          <Digits>{many}</Digits>
          <small>{of.join(" ")}</small>
        </span>
      )}
    </span>
  );
}

/** How they were out; else what they have hit; else whose they are. */
function Told({ moment: { line, facts }, team }: { moment: Moment; team: TeamMark | null }): ReactNode {
  if (line.length) return <Name forms={line} max={32} min={23} className={e.how} />;
  if (facts.length) {
    return (
      <span className={e.facts}>
        {facts.map(({ label, value }) => (
          <span key={label}>
            <b>{value}</b> {label}
          </span>
        ))}
      </span>
    );
  }
  return team && <Name forms={[team.name, team.code]} max={30} min={23} className={e.told} />;
}

function Rate({ sting: { about }, match }: OverlayElementProps["sting"]) {
  const bowls = about?.wickets != null;
  const rate = bowls ? economyText(about.runs, about.balls, ballsPerOverOf(match)) : strikeRateText(about?.runs, about?.balls);
  return rate && <span className={e.rate}>{bowls ? "Economy" : "Strike rate"} <b>{rate}</b></span>;
}

/* ---- the band ---- */

const BAND = { left: 330, right: 1660, top: 772, height: 118, step: 0 };

function paintFan(g: Pen, { c, blue, place }: { c: Theme; blue: boolean; place: Place }): void {
  const [lit, shade] = blue ? [c.four, c.fourShade] : [c.lit, c.shade];
  drawBloom(g, { x: 960, y: 930, petals: 36, radius: 1250, loose: 330, to: 700, fly: 70, turn: 1, shrink: 0.6, thin: 0.9, lit, shade, ceiling: 612 }, [0, 12], place);
}

function Band(props: OverlayElementProps["sting"]) {
  const { state, kind, layout } = props;
  const c = useTheme();
  const moves = useMotion();
  const behind = useAroundBar(layout);
  const moment = momentOf(props);
  const four = kind === "four";
  // A free hit is nobody's: what it means is said instead.
  const person = four ? moment.person : null;
  const photo = useWindow(person?.photo);
  const team = (state ? teamMarks(state) : []).find(({ no }) => no === person?.side) ?? null;
  // Beside the corner there is room for it a little smaller, under a bar at the top it stands lower.
  const place = layout === "compact" ? "translate(469px, 279px) scale(0.835)" : layout === "top" ? "translateY(110px)" : undefined;
  // The petals end where the bar begins.
  const fan: Place = [200, 540, 1520, layout === "bottom" ? 410 : 540];
  const from = photo ? 560 : 500;
  return (
    <div className={cn(s.look, e.event, !moves && s.still)}>
      <span className="sr-only">{moment.word}</span>
      <div ref={behind} className={e.behind}>
        <span className={cn(e.low, e.falls)} />
        <div className={e.placed} style={{ transform: place }}>
          <Art at={fan} paint={paintFan} by={{ c, blue: four, place: fan }} className={e.fans} style={{ transformOrigin: "760px 390px" }} />
        </div>
      </div>
      <div className={e.placed} style={{ transform: place }}>
        <span className={e.rising}>
          <Cast lines={[moment.word.toUpperCase()]} x={960} y={782} width={1120} height={200} deep={14} side={four ? c.four : undefined} className={e.rises} />
        </span>
        {person ? (
          <>
            <Stand {...BAND} className={e.opens} />
            <div className={cn(e.row, e.bandRow)} style={{ left: from, width: (photo ? 1476 : 1604) - from, top: BAND.top + 1 }}>
              <Name forms={person.name} max={64} min={40} className={e.who} />
              <Told moment={moment} team={null} />
              <Figure moment={moment} />
            </div>
            {photo ? <Window {...photo} x={262} y={592} width={250} height={298} className={e.mark} /> : team && <Medallion x={372} y={812} r={104} team={team} className={e.mark} />}
            {photo && team && <Medallion x={BAND.right - 94} y={832} r={70} team={team} className={e.seal} />}
          </>
        ) : (
          <>
            <Stand {...BAND} left={440} right={1480} className={e.opens} />
            <Name forms={moment.line.length ? moment.line : [team?.name ?? ""]} max={50} min={30} className={cn(e.row, e.alone, e.bandRow)} style={{ left: 510, width: 900, top: BAND.top + 1 }} />
          </>
        )}
      </div>
    </div>
  );
}
