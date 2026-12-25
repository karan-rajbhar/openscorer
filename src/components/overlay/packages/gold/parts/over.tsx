"use client";

/** The balls of an over, and one line cut in two. */

import { cn } from "~/lib/utils";
import type { LookParts } from "../../parts";
import { Fit, overBall, trayOf } from "../../shared";
import { Ball } from "../bar";
import { inkOf } from "../colours";
import gold from "../gold.module.css";
import css from "./parts.module.css";

export const Balls: LookParts["Balls"] = ({ tokens, toCome = 0, size: place = "third" }) => {
  const card = place === "card";
  const gap = card ? 18 : 10;
  const { shown, size } = trayOf(tokens.map(overBall), toCome, { room: card ? 880 : 860, size: card ? 112 : 50, least: 34, gap, letter: 0.48 });
  return (
    <ol aria-label="Balls" className={cn(css.balls, card && css.inCard)} style={{ gap }}>
      {shown.map((ball, i) => (
        <li key={i}>
          <Ball ball={ball} size={size} />
        </li>
      ))}
      {Array.from({ length: toCome }, (_, i) => (
        <li key={`to-come-${i}`} data-to-come="" className={gold.socket} style={{ width: size, height: size }} />
      ))}
    </ol>
  );
};

/** Each part in its side's enamel; where both are of one side the right one is of glass. The figures stand at the cut. */
export const Share: LookParts["Share"] = ({ part, left, right, size = "third" }) => {
  const card = size === "card";
  // However small a part is, what is written on it has its room.
  const least = card ? 36 : 28;
  const at = Math.min(100 - least, Math.max(least, part));
  return (
    <div className={cn(css.share, card && css.inCard)}>
      {[left, right].map((half, i) => {
        const ink = inkOf(half.side);
        const plain = i > 0 && left.side === right.side;
        return (
          <span key={i} className={cn(css.half, plain && css.plain)} style={{ flex: `${i ? 100 - at : at} 1 0`, ...(!plain && { color: ink("ink"), background: `linear-gradient(${ink("enamel-0")}, ${ink("enamel-1")} 45%, ${ink("enamel-2")})` }) }}>
            <Fit forms={half.label} max={card ? 30 : 27} min={22} className={css.fill} />
            <b>{half.value}</b>
          </span>
        );
      })}
    </div>
  );
};
