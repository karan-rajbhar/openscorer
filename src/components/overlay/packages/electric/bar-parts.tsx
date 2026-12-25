"use client";

/** What the score bar is put together from, in play and before and after it. */

import { useEffect, useState } from "react";
import { ballText, trayOf, type BarPlay } from "../shared/bar";
import type { MatchSide } from "../shared/marks";
import { el } from "./colour";
import { Crest } from "./crest";
import styles from "./electric.module.css";
import { Figures } from "./letters";
import { at, Shadow, Slat } from "./material";

/** In the bar's own px: the foot of its plates (the rail is 5 more), how much lower the glass begins, the height at which an x counts. */
export const FOOT = 92;
const STEP = 5;
export const MID = 46;
/** All words stand on one line, all figures on another. */
export const WORDS = 38;
export const FIGURES = 78;
/** Where a leaning edge or line stands at the height `y`. */
export const x = (px: number, y: number) => at(px, y, MID);
/** Both ends, and the plates' heights. */
export const A0 = 56;
export const B1 = 1866;
export const PLATE = { y1: 0, y2: FOOT } as const;
export const GLASS = { y1: STEP, y2: FOOT } as const;

/** Under both ends the same: the shadow, the bed of the glass, two slats in each side's colours. */
export const Ends = ({ left, right, from, to }: { left: MatchSide; right: MatchSide; from: number; to: number }) => (
  <>
    <Shadow x1={A0 - 16} x2={B1 + 16} y1={10} y2={FOOT + 7} blur={7} opacity={0.5} />
    <rect x={from} y={STEP} width={to - from} height={FOOT - STEP} fill={el("rail")} />
    <Slat {...PLATE} x={A0 - 20} width={5} side={left.no} kind="edge" />
    <Slat {...PLATE} x={A0 - 12} width={9} side={left.no} />
    <Slat {...PLATE} x={B1 + 3} width={9} side={right.no} />
    <Slat {...PLATE} x={B1 + 15} width={5} side={right.no} kind="edge" />
  </>
);

/** The crests lie on top of everything, the rail too. */
export const EndCrests = ({ left, right }: { left: MatchSide; right: MatchSide }) => (
  <>
    <Crest team={left} size={120} style={{ position: "absolute", left: 56, top: -13 }} />
    <span className={styles.waits}>
      <Crest team={right} size={120} style={{ position: "absolute", left: 1756, top: -13 }} />
    </span>
  </>
);

/** For its first second: what stands on the plates waits for them. */
export function useEntry(): true | undefined {
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setEntering(false), 1000);
    return () => clearTimeout(timer);
  }, []);
  return entering || undefined;
}

/** `on`, and `ms` longer: the time it takes to go. */
export function useGoing(on: boolean, ms: number): boolean {
  const [there, setThere] = useState(on);
  if (on && !there) setThere(true);
  useEffect(() => {
    if (on) return;
    const timer = setTimeout(() => setThere(false), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return on || there;
}

/** What holds for a while: a small plate that comes out from behind the bar's edge, at its place `left`. A free hit is live, the others are not. */
export function Mark({ on, live = false, left, below, children }: { on: boolean; live?: boolean; left: number; below: boolean; children: string }) {
  if (!useGoing(on, 300)) return null;
  return (
    <span className={styles.mark} data-below={below || undefined} style={{ left: x(left, below ? FOOT + 17 : -12) }}>
      <span data-live={live || undefined} data-gone={!on || undefined}>
        <b className={styles.head}>{children}</b>
      </span>
    </span>
  );
}

export const BatShape = () => (
  <>
    <rect x={-1.6} y={-17} width={3.2} height={10.6} rx={1.3} />
    <path d="M-1.6 -7H1.6Q2 -4.8 4 -4.2L4.3 12.4Q0 15.6 -4.3 12.4L-4 -4.2Q-2 -4.8 -1.6 -7Z" />
  </>
);

/** Who is on strike. */
export const Bat = ({ size }: { size: number }) => (
  <svg aria-hidden="true" className={styles.bat} width={size * 20} height={size * 26} viewBox="-13 -13 20 26">
    <g transform="rotate(40)" fill="currentColor">
      <BatShape />
    </g>
  </svg>
);

/** Blue is a four, violet a six, red a wicket, ice the runs that were run, lilac an extra. */
export const kindOf = (token: string) => (token.startsWith("W") ? "wicket" : /^[0.]$/.test(token) ? "dot" : token === "4" ? "four" : token === "6" ? "six" : /^\d$/.test(token) ? "run" : "extra");

/** The balls of the over: a gauge that fills up, in a dark slot, so that its colours hold on every side's enamel. */
export function Gauge({ left, top, width, height, play }: { left: number; top: number; width: number; height: number; play: Pick<BarPlay, "balls" | "toCome"> }) {
  const { shown, size } = trayOf(play.balls, play.toCome, { room: width, size: Math.floor((width - 5 * 3) / 6), least: 24, gap: 3, letter: 0.46 });
  const chip = { minWidth: size, height };
  return (
    <span className={styles.gauge} style={{ left, top, height }} aria-label="This over">
      {shown.map((ball, i) => {
        const kind = kindOf(ball.token);
        return (
          <i key={i} data-ball={kind} style={chip}>
            <b>{kind === "dot" ? "" : ballText(ball)}</b>
          </i>
        );
      })}
      {Array.from({ length: play.toCome }, (_, i) => (
        <i key={`next-${i}`} data-ball={i ? "none" : "next"} style={chip} />
      ))}
    </span>
  );
}

/** The score, as large as it fits: all its figures are of one width, so it needs no measuring. */
export function Total({ children, max, width }: { children: string; max: number; width: number }) {
  const digits = children.replace(/\D/g, "").length;
  return (
    <span className={styles.total} style={{ fontSize: Math.floor(Math.min(max, width / (digits * 0.55 + 0.44))) }}>
      <Figures>{children}</Figures>
    </span>
  );
}
