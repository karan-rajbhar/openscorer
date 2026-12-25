"use client";

/**
 * A lower third: the player in their frame, the name on enamel, and under it
 * what they did: lit where it is of now, on glass where it is of before.
 */

import { Children, isValidElement, type CSSProperties, type ReactNode } from "react";
import type { ThirdProps } from "../../parts";
import { Fit, thirdAnchor } from "../../shared";
import { paint } from "../colour";
import { Crest } from "../crest";
import look from "../electric.module.css";
import { Letters } from "../letters";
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
      {value}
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

/** `lone`: the figure by itself takes little more than it needs. */
type Tile = [lit: boolean, what: ReactNode, lone?: true];

/** What stands in the second row, and how high it is. The figure is lit, with the facts that are of the same: those of the whole tournament are not. */
function tilesOf(figure: ThirdProps["figure"], given: readonly ReactNode[], lit: boolean): { tiles: Tile[]; height: number; words: number } {
  const [first, ...rest] = given;
  const facts = isValidElement<FactsProps>(first) && first.type === Facts ? first.props : null;
  const said = isValidElement<{ text: string }>(first) && first.type === Note ? first.props.text : "";
  const others = given.map((what): Tile => [false, what]);
  if (facts) {
    const same = !facts.label || facts.label === "This innings";
    const tiles: Tile[] = !figure ? others : same ? [[lit, <FactRow key="now" {...facts} lead={figure} />], ...rest.map((what): Tile => [false, what])] : [[lit, <FactRow key="now" items={[]} lead={figure} />, true], ...others];
    return { tiles, height: 107, words: 0 };
  }
  const words = said.length * 15 + (figure ? 150 + figure.value.length * 34 : 0);
  if (figure) return { tiles: [[lit, <Figure key="figure" figure={figure} />, true], ...others], height: 84, words: said ? words : 0 };
  return { tiles: others, height: said ? (said.length > 72 ? 88 : 62) : 84, words };
}

export function Third({ label, layout, side, tone = "plain", eyebrow, title, figure, person, crest, children }: ThirdProps) {
  const given = Children.toArray(children);
  // A figure with nothing beside it: what it is of ("6th wicket partnership") stands there, and the name has its row to itself.
  const alone = !given.length && figure && eyebrow;
  const over = alone ? null : eyebrow;
  // Who is out is lit no more.
  const out = tone === "wicket";
  const { tiles, height: low, words } = tilesOf(figure, alone ? [<Note key="of" text={alone} />] : given, !out);
  // Two rows, or one that is higher.
  const two = tiles.length > 0;
  const top = two ? 62 : 86;
  const height = top + (two ? low + 2 : 0) + RAIL;
  const mid = height / 2;
  const from = person ? 188 : crest ? Math.round(height * 0.86) : 0;
  const paints = out ? "out" : side;
  const own = person && crest;
  const anchor = thirdAnchor(layout);
  const width = Math.max(widthOf(from, typeof title === "string" ? title : (title[0] ?? ""), over) + (own ? 70 : 0), words ? Math.min(1180, from + 90 + words) : 0);
  return (
    <Letters aria-label={label} style={anchor}>
      <div data-tone={tone} className={css.third} style={{ ...dye(paints), minWidth: Math.min(width, Number(anchor.maxWidth) - 40), height, "--from": `${from}px` } as CSSProperties}>
        <Ends />
        <div className={css.called} style={{ ...lean(top / 2, mid), height: top, color: paint(paints)("on") }}>
          <Plate kind="enamel" side={paints} />
          <Fit forms={title} max={two ? 48 : 56} min={32} className={look.head} style={{ flex: "1 1 0" }} />
          {over && <Fit forms={[over, over.split(" · ").at(-1)!]} max={26} min={22} className={look.lab} style={{ flex: `0 1 ${over.length * 13.4}px`, maxWidth: "44%", textAlign: "right" }} />}
          {own && <Crest team={{ ...own, code: "" }} size={top + 2} style={{ flex: "none" }} />}
        </div>
        {two && (
          <div className={css.second} style={{ ...lean(top + 2 + low / 2, mid), height: low }}>
            {tiles.map(([isLit, what, lone], i) => (
              <div key={i} className={css.tile} data-lit={isLit ? "" : undefined} style={lone && { flexGrow: 0.35 }}>
                <Plate kind={isLit ? "lit" : "glass"} />
                {what}
              </div>
            ))}
          </div>
        )}
        {person && (
          <span className={css.photo}>
            <Frame person={person} x1={0} x2={from} y1={-OVER} y2={height - RAIL} rise={24} mid={mid} rim={out ? RIM.waits : RIM.live} scale={1.4} off={out} />
          </span>
        )}
        {!person && crest && <Crest team={crest} size={height + 8} style={{ position: "absolute", left: Math.round(from * 0.5 - (height + 8) * 0.4675) + 4, top: -8 }} />}
      </div>
    </Letters>
  );
}
