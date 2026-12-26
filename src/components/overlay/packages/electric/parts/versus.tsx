"use client";

/** Two sides facing each other over a light: each in its enamel, and what there is to say of it under it. Who has won is lit. */

import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import type { LookParts, VersusHalf } from "../../parts";
import { Fit } from "../../shared/fit";
import { paint } from "../colour";
import { Crest } from "../crest";
import look from "../electric.module.css";
import { Rows } from "../letters";
import { Art } from "../material";
import { CAP, Shout, wordWidth } from "../shout";
import css from "./faces.module.css";
import { Plate } from "./plate";

/** The enamel's height, with a line under it and alone; and what the light between them takes of each side. */
const [WITH, ALONE] = [208, 300];
const LIGHT = 74;

function Half({ half: { team, value, note, strong }, last, width, high }: { half: VersusHalf; last: boolean; width: number; high: number }) {
  const crest = Math.min(high * 0.94, width * 0.36);
  const from = crest * 0.93 + 22;
  return (
    <div className={css.half}>
      <div className={css.side} style={{ height: high, color: paint(team.no)("on") }}>
        <Plate kind="enamel" side={team.no} />
        <Crest team={team} size={crest} style={{ position: "absolute", top: (high - crest) / 2, [last ? "right" : "left"]: last ? 0 : 10 }} />
        <span className={css.words} style={{ [last ? "right" : "left"]: from }}>
          <Rows forms={[team.name, team.code]} width={Math.max(1, width - from - LIGHT)} height={high} max={78} min={27} most={3} className={look.name} />
        </span>
      </div>
      {value && (
        <div className={css.made} style={{ color: strong ? "var(--el-tile-ink)" : "var(--el-ink)" }}>
          <Plate kind={strong ? "lit" : "glass"} />
          {/\d/.test(value) ? (
            <b className={look.num} style={{ position: "relative", fontSize: Math.min(100, 760 / value.length) }}>
              {value}
            </b>
          ) : (
            <Fit forms={value} max={54} min={30} className={look.name} style={{ flex: "0 1 88%", textAlign: "center" }} />
          )}
          {note && (
            <span className={look.lab} style={{ position: "relative", fontSize: 30 }}>
              {note}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function Versus({ left, right, middle = "v" }: ComponentProps<LookParts["Versus"]>) {
  const ref = useRef<HTMLDivElement>(null);
  const [all, setAll] = useState(1240);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => box.clientWidth && setAll(box.clientWidth);
    measure();
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    watch?.observe(box);
    return () => watch?.disconnect();
  }, []);
  const high = left.value || right.value ? WITH : ALONE;
  const [word, size] = [middle.toUpperCase(), high * 0.62];
  return (
    <div ref={ref} className={css.versus}>
      <Half half={left} last={false} width={(all - 4) / 2} high={high} />
      <Half half={right} last width={(all - 4) / 2} high={high} />
      <div className={css.middle}>
        <Art width={1} height={1}>
          <Shout word={word} x={(-wordWidth(word, 118) * size) / 2} y={high / 2 + (size * CAP) / 2} size={size} side={null} />
        </Art>
      </div>
    </div>
  );
}
