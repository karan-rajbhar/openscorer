"use client";

/**
 * A lower third: the player in their frame, the name on enamel, and under it
 * what they did: lit where it is of now, on glass where it is of before.
 */

import { Children, isValidElement, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { ThirdProps } from "../../parts";
import { Fit, thirdAnchor } from "../../shared";
import { paint } from "../colour";
import { Crest } from "../crest";
import look from "../electric.module.css";
import { Figures, Letters } from "../letters";
import { LEAN } from "../material";
import { Frame, RIM } from "../photo";
import { FactRow, Facts, type FactsProps } from "./facts";
import { Ends, Note } from "./lines";
import css from "./parts.module.css";
import { dye, Plate } from "./plate";

const RAIL = 5;
/** How far a player's picture stands out over the plate. */
const OVER = 30;

/** All of it leans as one sheet: so far the plates of a row at the height `y` stand to the right. */
const lean = (y: number, mid: number) => {
  const by = `${Math.round(LEAN * (mid - y))}px`;
  return { "--start": by, "--end": by } as CSSProperties;
};

const Figure = ({ figure: { value, note } }: { figure: NonNullable<ThirdProps["figure"]> }) => (
  <span className={css.figure}>
    <b className={look.num} style={{ fontSize: 60 }}>
      <Figures>{value}</Figures>
    </b>
    {note && (
      <span className={look.lab} style={{ fontSize: 25 }}>
        {note}
      </span>
    )}
  </span>
);

/** About how wide the words of a row are, px: a short row of facts does not squeeze the name over it. */
const widthOf = (from: number, title: string, eyebrow: string | null | undefined) => Math.round(from + 90 + title.length * 28 + (eyebrow ? 30 + eyebrow.length * 13.4 : 0));

export function Third({ label, layout, side, tone = "plain", eyebrow, title, figure, person, crest, children }: ThirdProps) {
  const [first, ...rest] = Children.toArray(children);
  const facts = isValidElement<FactsProps>(first) && first.type === Facts ? first.props : null;
  const said = isValidElement<{ text: string }>(first) && first.type === Note ? first.props.text : null;
  const two = first !== undefined;
  // Two rows, or one that is higher.
  const top = two ? 62 : 86;
  const low = facts ? 107 : said && !figure ? (said.length > 72 ? 88 : 62) : 84;
  const height = top + (two ? low + 2 : 0) + RAIL;
  const mid = height / 2;
  const from = person ? 188 : crest ? Math.round(height * 0.86) : 0;
  const paints = tone === "wicket" ? "out" : side;
  const longest = typeof title === "string" ? title : (title[0] ?? "");
  const own = person && crest;
  const anchor = thirdAnchor(layout);
  const width = Math.max(widthOf(from, longest, eyebrow) + (own ? 70 : 0), said ? Math.min(1180, from + 90 + said.length * 15 + (figure ? 150 + figure.value.length * 34 : 0)) : 0);
  return (
    <Letters aria-label={label} style={anchor}>
      <div data-tone={tone} className={css.third} style={{ ...dye(paints), minWidth: Math.min(width, Number(anchor.maxWidth) - 40), marginLeft: 20, height, "--from": `${from}px` } as CSSProperties}>
        <Ends />
        <div className={css.called} style={{ ...lean(top / 2, mid), height: top, color: paint(paints)("on") }}>
          <Plate kind="enamel" side={paints} />
          <Fit forms={title} max={two ? 48 : 56} min={32} className={look.head} style={{ flex: "1 1 0" }} />
          {eyebrow && <Fit forms={[eyebrow, eyebrow.split(" · ").at(-1)!]} max={26} min={22} className={look.lab} style={{ flex: `0 1 ${eyebrow.length * 13.4}px`, textAlign: "right" }} />}
          {own && <Crest team={own} size={top + 2} style={{ flex: "none" }} />}
          {!two && figure && (
            <span className={css.tile} data-lit="">
              <Plate kind="lit" />
              <Figure figure={figure} />
            </span>
          )}
        </div>
        {two && (
          <div className={css.second} style={{ ...lean(top + 2 + low / 2, mid), height: low }}>
            <div className={css.tile} data-lit={(facts && figure) || undefined}>
              <Plate kind={facts && figure ? "lit" : "glass"} />
              {figure && !facts && (
                <span className={css.tile} data-lit="">
                  <Plate kind="lit" />
                  <Figure figure={figure} />
                </span>
              )}
              {facts ? <FactRow {...facts} lead={figure} /> : first}
            </div>
            {rest.map((more, i) => (
              <div key={i} className={css.tile}>
                <Plate />
                {more}
              </div>
            ))}
          </div>
        )}
        {person && <Frame person={person} x1={0} x2={from} y1={-OVER} y2={height - RAIL} rise={24} mid={mid} rim={tone === "wicket" ? RIM.waits : RIM.live} scale={1.4} off={tone === "wicket"} />}
        {!person && crest && <Crest team={crest} size={height + 8} style={{ position: "absolute", left: Math.round(from * 0.5 - (height + 8) * 0.4675) + 4, top: -8 }} />}
      </div>
    </Letters>
  );
}
