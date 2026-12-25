"use client";

/** A side's crest: its logo in a mount of the look's own, or the look's crest with the side's letters. */

import type { CSSProperties } from "react";
import type { SideNo, TeamMark } from "../parts";
import { useImageFallback } from "../shared/use-image-fallback";
import { paint } from "./colour";
import styles from "./electric.module.css";
import { Band, ref, Stops, useArtId } from "./material";

const SHIELD = "M-37 -40L37 -49V8C37 27 19 42 0 51C-19 42 -37 27 -37 8Z";
/** How far these letters lean beyond their own italic, to stand parallel to the edges. */
const MORE = -3.4;

/** So that the code fills the shield and stays within it: M and W are wide, I is narrow. */
const wide = (code: string) => [...code.toUpperCase()].reduce((sum, letter) => sum + (/[MW]/.test(letter) ? 0.84 : /[IJ1]/.test(letter) ? 0.34 : 0.6), 0);

/** Two bats engraved behind the letters, and a ball in the tip. */
function OwnField({ side }: { side: SideNo | null }) {
  const c = paint(side);
  const id = useArtId();
  return (
    <>
      <radialGradient id={id} cx={0.35} cy={0.3} r={0.75}>
        <Stops list={[[0, c("ball-hot")], [0.6, c("ball")], [1, c("ball-foot")]]} />
      </radialGradient>
      <g transform="skewX(-15)">
        <Band x1={-38} x2={38} y1={-50} y2={52} stops={[[0, c("hot")], [0.4, c("main")], [1, c("deep")]]} />
        <rect x={0} y={-50} width={40} height={102} fill={c("deep")} opacity={0.3} />
        {[38, -38].map((turn) => (
          <path key={turn} transform={`translate(0 2) rotate(${turn})`} d="M-3 -52H3V-24H-3ZM-6.5 -22Q0 -27 6.5 -22L7.5 34Q0 41 -7.5 34Z" fill={c("bat")} fillOpacity={0.13} stroke={c("batline")} strokeOpacity={0.16} strokeWidth={0.8} />
        ))}
        <path d="M-60 -70H60V-22Q0 -20 -60 2Z" fill="#fff" opacity={0.18} />
        <circle cy={33} r={8.2} fill={ref(id)} stroke="#07041f" strokeOpacity={0.45} />
        <g transform="translate(0 33) rotate(28)" fill="none" stroke={c("seam")}>
          <path d="M0 -8V8" strokeWidth={0.9} />
          <path d="M-2.3 -7.6V7.6M2.3 -7.6V7.6" strokeWidth={1.3} strokeDasharray="1.5 1.1" />
        </g>
      </g>
    </>
  );
}

/** The code over the field, and a long one over the rim too: never smaller than it can be read (`least`). Where it has no room at all the bats and the ball are the crest: the name stands beside it. */
function Letters({ code, side, least }: { code: string; side: SideNo | null; least: number }) {
  const c = paint(side);
  const size = Math.max(least, Math.min(46, Math.max(64, 27 + 13 * wide(code)) / wide(code)));
  if (size * wide(code) > 100) return null;
  const word = (down: number, more: object) => (
    <text className={styles.crestword} transform={`translate(-2 ${size * 0.364 - 6 + down}) skewX(${MORE})`} textAnchor="middle" fontSize={size} {...more}>
      {code.toUpperCase()}
    </text>
  );
  return (
    <>
      {word(2.2, { "data-deco": "", fill: c("under"), stroke: c("under"), strokeWidth: 5, strokeLinejoin: "round", strokeOpacity: 0.9 })}
      {word(0, { fill: c("on") })}
    </>
  );
}

/**
 * The shield leans with everything else and its top climbs to the right: a
 * rim of metal in the side's second colour, and in it the logo on white, or
 * enamel in the side's first colour with its code. As high as `size`; its
 * middle is the middle of its box.
 */
export function Crest({ team, size, style }: { team: TeamMark; size: number; style?: CSSProperties }) {
  const logo = useImageFallback(team.logo);
  const id = useArtId();
  const c = paint(team.no);
  const rim = (colour: string, width: number, opacity = 1) => <path d={SHIELD} fill="none" stroke={colour} strokeWidth={width} strokeMiterlimit={6} strokeOpacity={opacity} />;
  return (
    <svg aria-hidden="true" data-crest="" viewBox="-58 -62 116 124" width={size * 0.935} height={size} className={styles.crest} style={style}>
      <clipPath id={`${id}s`}>
        <path d={SHIELD} transform="skewX(-15)" />
      </clipPath>
      <linearGradient id={`${id}a`} gradientUnits="userSpaceOnUse" x1={-46} y1={-58} x2={40} y2={60}>
        <Stops list={[[0, c("m0")], [0.22, c("m1")], [0.42, c("m2")], [0.55, c("m3")], [0.78, c("m1")], [1, c("m4")]]} />
      </linearGradient>
      <linearGradient id={`${id}b`} gradientUnits="userSpaceOnUse" x1={-40} y1={-50} x2={44} y2={56}>
        <Stops list={[[0, c("m4")], [0.3, c("m2")], [0.5, c("m3")], [0.72, c("m2")], [1, c("m0")]]} />
      </linearGradient>
      <g transform="skewX(-15)">
        {rim("#07041f", logo.show ? 18 : 22, 0.85)}
        {rim(ref(`${id}a`), logo.show ? 14 : 18)}
        {rim(ref(`${id}b`), logo.show ? 6.5 : 8.5)}
        {rim("#07041f", 3, 0.7)}
      </g>
      <g clipPath={ref(`${id}s`)}>
        {logo.show ? (
          <>
            <rect x={-60} y={-60} width={120} height={120} fill="#fff" />
            <image href={team.logo!} onError={logo.onError} x={-41} y={-47} width={82} height={88} preserveAspectRatio="xMidYMid meet" />
          </>
        ) : (
          <OwnField side={team.no} />
        )}
      </g>
      <g transform="skewX(-15)">{rim("#fff", 1, 0.5)}</g>
      {!logo.show && <Letters code={team.code} side={team.no} least={(19.6 * 124) / size} />}
    </svg>
  );
}
