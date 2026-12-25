"use client";

/**
 * Lower thirds: a pane of midnight glass between two cuts. It begins with a
 * field of the side's enamel, where the photo stands in a blade of its own, or
 * the crest where there is none. Above the edge of gold who and how much,
 * below it the facts.
 */

import { Children, memo } from "react";
import { cn } from "~/lib/utils";
import type { LookParts, SideNo, ThirdProps } from "../../parts";
import { LOWER, scoreBugAnchor, thirdAnchor } from "../../shared";
import { useImageFallback } from "../../shared/use-image-fallback";
import { g, inkOf } from "../colours";
import { Crest } from "../crest";
import { Art, enamel, glass, LEAN, slab, SPOT } from "../draw";
import { Name } from "../letters";
import { Root } from "../root";
import { apart, Figure, Ticked } from "./figure";
import css from "./parts.module.css";
import { Blade } from "./portrait";

/** The name and the figure; under them one row of facts, or two, each on one line. */
const UPPER = 100;
const STRIP = { one: 70, more: 42 };

interface PaneProps {
  width: number;
  height: number;
  /** Where the strip begins; null: there is none. */
  cut: number | null;
  /** What the field at its beginning is made of, how wide it is, and one at its end under the crest. */
  field: SideNo | null | "red" | "gold";
  from: number;
  end?: number;
}

/** Its light is a narrow one: the word on the field must read, whichever metal a producer chose. */
const FIELDS = {
  red: { metal: [[0, g("wicket-0")], [1, g("wicket-1")]], glow: g("wicket-0") },
  gold: { metal: [[0, g("metal-1")], [0.24, g("metal-4")], [1, g("metal-5")]], glow: g("metal-4") },
} as const;

/** Three blades after a field, each thinner than the last. */
const BLADES = [[7, 6], [17.5, 3.8], [25.5, 2.1]] as const;

const Pane = memo(function Pane({ width, height: h, cut, field, from, end = 0 }: PaneProps) {
  const m = h / 2;
  const own = field === "red" || field === "gold" ? FIELDS[field] : null;
  const side = field === "red" || field === "gold" ? null : field;
  const glow = own?.glow ?? inkOf(side)("glow");
  return (
    <Art box={[-60, -30, width + 120, h + 70]}>
      {(pen) => (
        <>
          <path d={slab(4, width - 4, 10, h + 8, m)} opacity={0.55} filter={pen.soft(11)} />
          {pen.double(0, 0, h, -1, { w: 3.4, gap: 3.6, hair: 1.5 })}
          {pen.double(width, 0, h, 1, { w: 3.4, gap: 3.6, hair: 1.5 })}
          <path d={slab(-1, width + 1, -1.5, h + 1.5, m)} fill={g("gap")} />
          {glass(pen, slab(0, width, 0, h, m), 0, h)}
          <path d={slab(0, width, 0, h, m)} fill={pen.lines(9, 1.2, 0.05, "#fff")} />
          {[[width * 0.62, 130], [width * 0.75, 22]].map(([x, w]) => (
            <path key={x} d={slab(x!, x! + w!, 0, h, m)} fill="#fff" opacity={0.05} />
          ))}
          {cut !== null && (
            <>
              <path d={slab(from, width, cut, h, m)} fill={pen.down(cut, h, [[0, g("well-0"), 0.96], [1, g("well-1"), 0.8]])} />
              <path d={slab(from, width, cut - 1, cut + 1, m)} fill={pen.edge(from, width, 2)} />
            </>
          )}
          {own ? (
            <>
              <path d={slab(0, from, 0, h, m)} fill={pen.down(0, h, own.metal)} />
              <path d={slab(0, from, 0, h, m)} fill={pen.lines(6, 1, 0.07, "#fff")} />
            </>
          ) : (
            enamel(pen, side, 0, from, 0, h, m)
          )}
          <path d={slab(from, from + 3, 0, h, m)} fill={g("gap")} />
          {BLADES.map(([x, w]) => (
            <path key={x} d={slab(from + x, from + x + w, 0, h, m)} fill={glow} />
          ))}
          {end > 0 && (
            <>
              {enamel(pen, side, width - end, width, 0, h, m)}
              <path d={slab(width - end - 3, width - end, 0, h, m)} fill={g("gap")} />
              {BLADES.map(([x, w]) => (
                <path key={x} d={slab(width - end - x - w, width - end - x, 0, h, m)} fill={glow} />
              ))}
            </>
          )}
          <path d={slab(0, width, 0, 1.7, m)} fill={pen.over(0, width, [[0, "#fff", 0.8], [0.2, g("lit"), 0.55], [0.45, "#fff"], [0.7, g("lit"), 0.5], [1, "#fff", 0.75]])} />
          <ellipse cx={width * 0.6} cy={0.9} rx={150} ry={2.6} fill={pen.spot(SPOT)} />
          <path d={slab(0, width, h - 4.6, h, m)} fill={g("gap")} opacity={0.7} />
          <path d={slab(0, width, h - 2.6, h, m)} fill={pen.edge(0, width, 2)} />
        </>
      )}
    </Art>
  );
});

/** What stands at the end of the name: a person's figure and any other number in gold, a side's score as in the bar. */
function Made({ value, note, person }: NonNullable<ThirdProps["figure"]> & { person: boolean }) {
  const [number, words] = note ? apart(note) : [null, null];
  return (
    <span className={cn(css.made, (person || !value.includes("-")) && css.cast)}>
      <Figure value={value} whole={person} />
      {note && (
        <span className={css.under}>
          {number && <b>{number}</b>}
          <span>{words}</span>
        </span>
      )}
    </span>
  );
}

/** Where a pane begins and how wide it may be: its lower corner stands over the bar's. */
function placeOf(layout: ThirdProps["layout"]) {
  const { maxWidth, ...at } = thirdAnchor(layout);
  const inset = layout === "compact" ? 50 : 92;
  return { at: { ...at, marginLeft: inset }, room: Number(maxWidth) - inset - 46 };
}

export function Third({ label, layout, side, tone = "plain", eyebrow, title, figure, person, crest, children }: ThirdProps) {
  const photo = useImageFallback(person?.photo);
  const seen = !!person && photo.show;
  const { at, room } = placeOf(layout);
  const rows = Children.toArray(children).length;
  const height = UPPER + (rows > 1 ? rows * STRIP.more : rows && STRIP.one);
  // The photo or the crest stands on the field; without either it is a mark of colour.
  const field = seen ? 232 : crest ? 178 : 56;
  const width = Math.min(room, seen ? 1290 : crest ? 1230 : 1090);
  const high = Math.min(LOWER.height, height + 44);
  const right = seen && crest ? 146 : 66;
  // A side's long name makes way for its code.
  const above = eyebrow && crest ? [eyebrow, eyebrow.replace(crest.name, crest.code)] : eyebrow;
  return (
    <Root label={label}>
      <div data-tone={tone} className={css.third} style={{ ...at, width, height }}>
        <Pane width={width} height={height} cut={rows ? UPPER : null} field={tone === "wicket" ? "red" : tone === "notice" && !side ? "gold" : side} from={field} end={seen && crest ? 96 : 0} />
        {seen && (
          <span className={cn(css.lean, css.thirdPhoto)} style={{ left: 2 + (high - height) * 0.5 * LEAN, width: field - 44, height: high - 3 }}>
            <Blade person={person} />
          </span>
        )}
        {crest && (
          <span className={cn(css.thirdCrest, seen && css.atEnd)} style={{ bottom: rows ? -8 : -18, width: field }}>
            <Crest team={crest} size={high} />
          </span>
        )}
        <div className={css.words} style={{ left: field + 76 - (LOWER.height - height) * 0.1, right, height: UPPER }}>
          <div className={css.said}>
            {above && <Ticked forms={above} max={24} min={22} className={css.above} />}
            <Name forms={title} max={eyebrow ? 55 : 64} min={34} wide={84} className={css.who} />
          </div>
          {figure && <Made {...figure} person={!!person} />}
        </div>
        {rows > 0 && (
          <div className={css.strip} style={{ left: field + 40, right: right + 18, top: UPPER + 1, bottom: 3 }}>
            {children}
          </div>
        )}
      </div>
    </Root>
  );
}

/** A producer's words may be long: two lines, and smaller letters. */
export const Note: LookParts["Note"] = ({ text }) => (
  <p className={css.note} style={{ fontSize: text.length > 150 ? 23 : text.length > 72 ? 26 : 31 }}>
    {text}
  </p>
);

/** A producer's words on one line over the whole width. */
export const Line: LookParts["Line"] = ({ label, badge, text, place, layout }) => {
  const bar = place === "bar";
  const { at, room } = bar ? { at: { ...scoreBugAnchor(layout === "compact" ? "bottom" : layout), marginLeft: 52 }, room: 1688 } : placeOf(layout);
  const height = bar ? 92 : 76;
  const field = badge ? Math.min(room / 3, badge.length * 20 + 84) : 56;
  return (
    <Root label={label}>
      <div className={css.third} style={{ ...at, width: room, height }}>
        <Pane width={room} height={height} cut={null} field="gold" from={field} />
        {badge && (
          <span className={css.badge} style={{ left: 34, width: field - 58 }}>
            <Name forms={badge} max={34} min={23} wide={86} />
          </span>
        )}
        <div className={css.line} style={{ left: field + 62, right: 56 }}>
          <Ticked forms={text} max={bar ? 46 : 40} min={26} />
        </div>
      </div>
    </Root>
  );
};
