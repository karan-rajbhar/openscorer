"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { Painted } from "./canvas";
import { useAir, type MaterialName } from "./colours";
import css from "./fields.module.css";
import { piece, swingAt, type Ctx, type Material } from "./paint";
import { field, seam } from "./plate";

/** One field of a plate: what it is made of, and what stands in it. */
export interface Field {
  mat: MaterialName;
  node: ReactNode;
}

interface Drawn {
  width: number;
  /** Of each row. */
  heights: number[];
  /** Where a field ends and the next one begins: the same in every row. */
  cuts: number[];
  mats: Material[][];
}

const LEAN = 0.34;

function paintFields(ctx: Ctx, { width, heights, cuts, mats }: Drawn) {
  const h = heights.reduce((a, b) => a + b, 0);
  const lean = h * LEAN;
  const cut = (mid: number) => ({ mid, lean, y: 0, h });
  piece(ctx, { y: 0, h, left: { x: 0 }, right: cut(width - lean / 2), round: 2 }, mats[0]![0]!, () => {
    let y = 0;
    for (const [r, row] of mats.entries()) {
      const high = heights[r]!;
      row.forEach((mat, i) => {
        // A row with fewer fields: its last one goes on to the end.
        const [left, right] = [i ? cut(cuts[i - 1]!) : { x: -20 }, i < row.length - 1 ? cut(cuts[i]!) : { x: width + 40 }];
        field(ctx, { y, h: high, left, right }, mat, r || mat.rim[1] > 0.5 ? 0.6 : 0.2);
      });
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y, width, high);
      ctx.clip();
      for (const mid of cuts.slice(0, row.length - 1)) seam(ctx, { y: 0, h }, mid, lean);
      ctx.restore();
      y += high;
    }
  });
}

/**
 * One plate for all there is to say, in one or two rows. It is as long as
 * that, and divided by the S, which goes through both rows.
 */
export function Plate({ rows, heights, className, style }: { rows: Field[][]; heights: number[]; className?: string; style?: CSSProperties }) {
  const air = useAir();
  const ref = useRef<HTMLDivElement>(null);
  const [{ width, cuts }, setSize] = useState({ width: 0, cuts: [] as number[] });
  const columns = Math.max(...rows.map((r) => r.length));
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const longest = [...grid.children].filter((c) => c instanceof HTMLElement && c.dataset.first === "") as HTMLElement[];
      const next = { width: grid.offsetWidth, cuts: longest.slice(1).map((c) => c.offsetLeft) };
      setSize((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
    };
    measure();
    const watcher = new ResizeObserver(measure);
    for (const box of [grid, ...grid.children]) watcher.observe(box);
    return () => watcher.disconnect();
  }, [columns, rows.length]);
  const full = rows.findIndex((r) => r.length === columns);
  // The S leans: what stands low between two of them stands further to the left.
  const high = heights.reduce((a, b) => a + b, 0);
  const aside = (r: number) => {
    const middle = heights.slice(0, r).reduce((a, b) => a + b, 0) + heights[r]! / 2;
    return Math.round(swingAt(0, high * LEAN, middle / high));
  };
  return (
    <div ref={ref} className={cn(css.plate, className)} style={{ ...style, gridTemplateColumns: `repeat(${columns}, auto)`, gridTemplateRows: heights.map((h) => `${h}px`).join(" ") }}>
      {width > 0 && <Painted width={width} height={high} pad={40} paint={paintFields} from={{ width, heights, cuts, mats: rows.map((row) => row.map((f) => air.material(f.mat))) }} />}
      {rows.map((row, r) =>
        row.map(({ mat, node }, i) => (
          <span
            key={`${r}-${i}`}
            data-first={r === full ? "" : undefined}
            className={css.field}
            style={{ left: i ? aside(r) : 0, gridRow: r + 1, gridColumn: i === row.length - 1 ? `${i + 1} / ${columns + 1}` : i + 1, color: mat === "pearl" ? "var(--air-text)" : `var(--air-${mat}-on)`, "--soft": mat === "pearl" ? "var(--air-text-3)" : `var(--air-${mat}-soft)` } as CSSProperties}
          >
            {node}
          </span>
        )),
      )}
    </div>
  );
}
