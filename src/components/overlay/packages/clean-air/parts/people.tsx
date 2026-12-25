"use client";

import type { CSSProperties } from "react";
import { rowHeight, type Forms, type LookParts } from "../../parts";
import { AvatarSlot } from "../../shared";
import { useMoves } from "../change";
import { Narrow } from "../narrow";
import css from "./people.module.css";

const whole = (name: Forms) => (typeof name === "string" ? name : (name[0] ?? ""));

/** Names under each other, divided by fine lines; few of them stand higher and larger. */
export const People: LookParts["People"] = ({ label, side, people, columns = 1, photos }) => {
  const moves = useMoves();
  const rows = Math.ceil(people.length / columns);
  const faces = photos && people.some((p) => p.photo);
  const height = rowHeight(rows, faces ? 74 : 66);
  const letters = Math.min(36, Math.round(height * 0.62));
  return (
    <ol aria-label={label} className={css.people} data-still={moves ? undefined : ""} style={{ gridTemplateRows: `repeat(${rows}, ${height}px)`, fontSize: letters, "--ball": side ? `var(--air-side${side}-strip)` : "var(--air-ink-2)" } as CSSProperties}>
      {people.map((p, i) => (
        <li key={p.id} className={css.row} style={{ "--i": Math.min(i % rows, 10) } as CSSProperties}>
          {faces && <AvatarSlot url={p.photo ?? null} name={whole(p.name)} className={css.face} style={{ width: height - 8, height: height - 8, background: `var(--air-side${side ?? 0}-silk)`, color: `var(--air-side${side ?? 0}-on)`, fontSize: Math.max(22, height * 0.4) }} imgStyle={{ width: "100%", height: "100%", objectFit: "cover" }} />}
          {!faces && p.no == null && <span className={css.ball} />}
          {p.no != null && <span className={css.no}>{p.no}</span>}
          <span className={css.name}>
            <Narrow forms={p.name} size={letters} least={24} wide={94} narrow={76} className={css.words} />
            {p.mark && <span className={css.mark}>({p.mark})</span>}
          </span>
          {p.figure && <b className={css.figure}>{p.figure}</b>}
          {p.note && <span className={css.note}>{p.note}</span>}
        </li>
      ))}
    </ol>
  );
};
