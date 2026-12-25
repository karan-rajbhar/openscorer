"use client";

/** Names in columns: a side's players, or the best of an innings with what they did. The surname is what one looks for: it stands out. */

import type { CSSProperties } from "react";
import { surnameOf } from "~/lib/surname";
import { cn } from "~/lib/utils";
import { rowHeight, type LookParts } from "../../parts";
import { inkOf } from "../colours";
import { Name } from "../letters";
import css from "./faces.module.css";
import { Face } from "./portrait";

function Called({ name }: { name: string }) {
  const last = surnameOf(name);
  const first = name.endsWith(last) ? name.slice(0, name.length - last.length) : "";
  return first ? (
    <>
      <i>{first}</i>
      {last}
    </>
  ) : (
    name
  );
}

export const People: LookParts["People"] = ({ label, side, people, columns = 1, photos }) => {
  const faces = photos && people.some((p) => p.photo);
  const rows = Math.ceil(people.length / columns);
  const height = rowHeight(rows, people.some((p) => p.figure) ? 58 : 78);
  const size = Math.max(24, Math.min(40, Math.round(height * 0.54)));
  const step = Math.min(34, 330 / rows);
  return (
    <ol aria-label={label} className={css.people} style={{ gridTemplate: `repeat(${rows}, ${height}px) / repeat(${columns}, minmax(0, 1fr))` }}>
      {people.map((p, i) => (
        <li key={p.id} className={cn(i % rows % 2 === 0 && css.lighter)} style={{ "--at": `${Math.round(200 + (i % rows) * step)}ms`, "--side": inkOf(side)("glow") } as CSSProperties}>
          {faces ? (
            <span className={css.face} style={{ width: height * 1.16, height: height - 6 }}>
              <Face person={{ name: [p.name].flat()[0]!, photo: p.photo ?? null, side }} />
            </span>
          ) : (
            <span className={css.dash} />
          )}
          {p.no !== undefined && <span className={css.no}>{p.no}</span>}
          <Name forms={p.name} max={size} min={22} wide={86}>
            {(name) => <Called name={name} />}
          </Name>
          {p.mark && <span className={css.mark}>{p.mark}</span>}
          {p.figure && (
            <b className={cn(css.made, i === 0 && css.first)} style={{ fontSize: size * 1.12 }}>
              {p.figure}
            </b>
          )}
          {p.note && <small>{p.note}</small>}
        </li>
      ))}
    </ol>
  );
};
