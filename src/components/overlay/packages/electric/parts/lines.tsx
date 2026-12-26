"use client";

/** What stands under a title: the balls of an over, a stand or a chance cut in two, a sentence; and a producer's words over the whole width. */

import type { CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { LayoutMode } from "../../../types";
import type { Forms, SideNo } from "../../parts";
import { ballText, overBall, Fit, SAFE, SAFE_WIDTH, scoreBugAnchor, thirdAnchor, trayOf } from "../../shared";
import { kindOf } from "../bar-parts";
import { el, paint } from "../colour";
import look from "../electric.module.css";
import { Letters, Words } from "../letters";
import css from "./parts.module.css";
import { dye, Plate } from "./plate";

const TRAY = { third: { room: 760, size: 62, height: 54 }, card: { room: 800, size: 118, height: 96 } } as const;

export function Balls({ tokens, toCome = 0, size = "third" }: { tokens: readonly string[]; toCome?: number; size?: "third" | "card" }) {
  const { room, size: most, height } = TRAY[size];
  const gap = size === "card" ? 6 : 4;
  const tray = trayOf(tokens.map(overBall), toCome, { room, size: most, least: 34, gap, letter: 0.4 });
  const chip: CSSProperties = { height, minWidth: tray.size };
  const over = (
    <ol aria-label="Balls" className={look.gauge} style={{ position: "relative", gap, height, width: "max-content" }}>
      {tray.shown.map((ball, i) => {
        const kind = kindOf(ball.token);
        return (
          <li key={i}>
            <i data-ball={kind} style={chip}>
              <b style={kind === "dot" ? undefined : { fontSize: Math.min(tray.size * 0.5, height * 0.6) }}>{kind === "dot" ? "" : ballText(ball)}</b>
            </i>
          </li>
        );
      })}
      {Array.from({ length: toCome }, (_, i) => (
        <li key={`next-${i}`} data-to-come="">
          <i data-ball={i ? "none" : "next"} style={chip} />
        </li>
      ))}
    </ol>
  );
  return size === "third" ? (
    over
  ) : (
    <div className={css.over}>
      <Plate />
      {over}
    </div>
  );
}

interface Half {
  label: string;
  value: string;
  side: SideNo | null;
}

/** Both have their words over one line, and that is cut exactly where it is. */
export function Share({ part, left, right, size = "third" }: { part: number; left: Half; right: Half; size?: "third" | "card" }) {
  const card = size === "card";
  // Of one side: the second is white.
  const other = left.side === right.side ? el("ink") : paint(right.side)("mark");
  const half = ({ label, value }: Half) => {
    // "34 (28)": the balls are said small.
    const [made = "", balls] = value.split(" ");
    return (
      <span className={css.half}>
        <Fit forms={label} max={card ? 38 : 30} min={22} className={look.name} style={{ flex: `0 1 ${label.length * (card ? 24 : 19)}px` }} />
        <span className={css.made}>
          <b className={look.num} style={{ fontSize: card ? 52 : 38 }}>
            {made}
          </b>{" "}
          {balls && (
            <span className={cn(look.lab, css.quiet)} style={{ fontSize: card ? 30 : 24 }}>
              {balls}
            </span>
          )}
        </span>
      </span>
    );
  };
  return (
    <div data-whole={card || undefined} className={cn(css.share, card && css.large)}>
      {half(left)}
      {half(right)}
      <i className={css.cut} style={{ "--part": `${Math.max(1.5, Math.min(98.5, part))}%`, "--one": paint(left.side)("mark"), "--two": other } as CSSProperties} />
    </div>
  );
}

export const Note = ({ text }: { text: string }) => <p className={cn(css.note, look.lab)}>{text.length < 48 ? <Words text={text} /> : text}</p>;

/** Words over the whole width: what they are is lit, what they say stands on enamel. */
export function Line({ label, badge, text, place, layout }: { label: string; badge?: string | null; text: Forms; place: "bar" | "third"; layout: LayoutMode }) {
  const where: CSSProperties = place === "bar" ? { ...scoreBugAnchor(layout === "compact" ? "bottom" : layout), left: SAFE.x, width: SAFE_WIDTH } : { ...thirdAnchor(layout), right: SAFE.x };
  return (
    <Letters aria-label={label} style={where}>
      <div className={css.line} style={dye(null)}>
        <Ends />
        <Plate kind="enamel" side={null} />
        {badge && (
          <span className={cn(css.badge, look.name)}>
            <Plate kind="lit" />
            <span>{badge}</span>
          </span>
        )}
        <Fit forms={text} max={42} min={26} className={look.head} style={{ flex: "1 1 0" }} />
      </div>
    </Letters>
  );
}

/** What a strip of the look ends in on both sides, and the rail with the current in it. */
export const Ends = () => (
  <>
    <i aria-hidden="true" className={css.back} />
    {(["-20px", "-12px"] as const).map((left, i) => (
      <i key={left} aria-hidden="true" className={i ? css.slat : css.edge} style={{ left }} />
    ))}
    {(["-12px", "-20px"] as const).map((right, i) => (
      <i key={right} aria-hidden="true" className={i ? css.edge : css.slat} style={{ right }} />
    ))}
    <i aria-hidden="true" className={css.rail} />
  </>
);
