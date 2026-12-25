"use client";

/** Names on pearl: a playing XI, the best of an innings. Before each the photo, or a petal in the side's colour. */
import { useContext, type ComponentProps } from "react";
import { rowHeight, type LookParts, type SideNo } from "../../parts";
import { useSide } from "../emblems";
import { Digits, Name } from "../letters";
import { inLight, useTheme } from "../theme";
import { OnCard } from "./card";
import { paintHead, Under } from "./ground";
import { Grown } from "./letters";
import { Face } from "./marks";
import l from "./lines.module.css";

/** One petal, folded along its middle. */
function Petal({ side }: { side: SideNo | null }) {
  const { main } = useSide(side);
  return (
    <svg viewBox="-1 -1 32 18" width={32} height={18} className={l.petal} aria-hidden="true">
      <path d="M0 8Q15 -7 30 8Z" fill={inLight(main, 0.26)} />
      <path d="M0 8Q15 23 30 8Z" fill={inLight(main, -0.34)} />
      <path d="M0 8Q15 -7 30 8Q15 23 0 8Z" fill="none" stroke="#0b1446" strokeOpacity=".4" />
    </svg>
  );
}

export function People({ label, side, people, columns = 1, photos }: ComponentProps<LookParts["People"]>) {
  const c = useTheme();
  const wide = useContext(OnCard) === "wide";
  const rows = Math.ceil(people.length / columns);
  // No head over them, as a table has.
  const height = rowHeight(rows - 1, wide ? 56 : 78);
  const letters = Math.min(40, Math.round(height * 0.6));
  const faces = photos && people.some((one) => one.photo);
  return (
    <ol aria-label={label} className={l.people} style={{ gridTemplateRows: `repeat(${rows}, ${height}px)` }}>
      {people.map((one) => {
        const [name = ""] = [one.name].flat();
        return (
          <li key={one.id} className={l.person}>
            {faces ? <Face person={{ name, photo: one.photo ?? null, side }} r={Math.round(height * 0.44)} /> : <Petal side={side} />}
            {one.no !== undefined && <Digits className={l.no}>{one.no}</Digits>}
            {/* A mark stands close to its name, a figure at the end of the row. */}
            {one.mark ? <Grown forms={one.name} max={letters} min={22} className={l.name} /> : <Name forms={one.name} max={letters} min={22} className={l.whole} />}
            {one.mark && (
              <span className={l.mark}>
                <Under paint={paintHead} by={{ c }} out={14} />
                <span>{one.mark}</span>
              </span>
            )}
            {one.figure && <Digits className={l.made}>{one.figure}</Digits>}
            {one.note && <Digits className={l.quiet}>{one.note}</Digits>}
          </li>
        );
      })}
    </ol>
  );
}
