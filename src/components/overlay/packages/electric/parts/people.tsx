"use client";

/** Names under each other, each on its plate of night glass: a side that plays, the best of an innings. */

import type { ComponentProps, CSSProperties } from "react";
import { cn } from "~/lib/utils";
import { rowHeight, type LookParts } from "../../parts";
import { Fit } from "../../shared/fit";
import look from "../electric.module.css";
import css from "./faces.module.css";
import { Portrait } from "./marks";
import { Plate } from "./plate";

const GAP = 4;

export function People({ label, side, people, columns = 1, photos }: ComponentProps<LookParts["People"]>) {
  const rows = Math.ceil(people.length / columns);
  const high = rowHeight(rows, 80) - GAP;
  const name = Math.min(40, Math.round(high * 0.67));
  const faces = photos && people.some((p) => p.photo);
  return (
    <ol aria-label={label} className={css.people} style={{ gridTemplateRows: `repeat(${rows}, ${high}px)`, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {people.map((p, i) => (
        <li key={p.id} data-face={faces || undefined} className={css.row} style={{ "--i": i % rows } as CSSProperties}>
          <Plate />
          {faces && <Portrait person={{ name: typeof p.name === "string" ? p.name : p.name[0]!, photo: p.photo ?? null, side }} width={high * 1.1} height={high} />}
          {p.no !== undefined && (
            <span className={cn(look.num, css.quiet)} style={{ width: 48, fontSize: name }}>
              {p.no}
            </span>
          )}
          <Fit forms={p.name} max={name} min={23} className={cn(look.name, css.who)} style={{ flex: "1 1 0" }} />
          {p.mark && (
            <span className={cn(look.lab, css.quiet)} style={{ fontSize: Math.max(22, name * 0.72) }}>
              ({p.mark})
            </span>
          )}
          {p.figure && (
            <b className={cn(look.num, css.who)} style={{ fontSize: Math.min(44, name * 1.24) }}>
              {p.figure}
            </b>
          )}
          {p.note && (
            <span className={cn(look.lab, css.quiet)} style={{ width: 52, fontSize: Math.max(23, name * 0.76), textAlign: "right" }}>
              {p.note}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
