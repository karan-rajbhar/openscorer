"use client";

import { useRef, type CSSProperties } from "react";
import { gridColumns, rowHeight, type Forms, type LookParts, type SideNo, type TableColumn, type TableRow } from "../../parts";
import { namesInLine } from "../../shared";
import { Painted } from "../canvas";
import { useAir, type Dye } from "../colours";
import { Medal } from "../medal";
import { Narrow } from "../narrow";
import { clothOf, fall, outline, shade, silk, swing, threads, veil, type Ctx } from "../paint";
import { Rule } from "./bits";
import { Figures, Told } from "./figures";
import { useReach } from "./sheet";
import css from "./table.module.css";

/** A row of the side's own cloth: solid, its folds where it comes in. `left`, `right`: it reaches to the edge of its sheet there; else the S ends it. */
export function paintEnamel(ctx: Ctx, { x = 0, w, h, dye, left = true, right = true }: { x?: number; w: number; h: number; dye: Dye; left?: boolean; right?: boolean }) {
  const { strip } = dye;
  ctx.translate(x, 0);
  const end = { lean: h * 0.36, y: 0, h };
  ctx.clip(new Path2D(outline({ y: 0, h, left: left ? { x: -20 } : { mid: h * 0.2, ...end }, right: right ? { x: w + 20 } : { mid: w - h * 0.2, ...end }, round: 3 })));
  ctx.fillStyle = fall(ctx, 0, h, [[0, shade(strip, 0.06)], [0.5, strip], [1, shade(strip, -0.08)]]);
  ctx.fillRect(0, 0, w, h);
  const cloth = clothOf([[0, swing(-14, -2, h + 4, 40)], [1, swing(62, -2, h + 4, 58)]]);
  silk(ctx, { cloth, folds: [[0, 0.05, -0.05], [0.3, -0.1, -0.16], [0.3001, 0.12, 0.05], [0.62, -0.08, -0.13], [0.6201, 0.1, 0.02], [1, 0.05, -0.08]], colour: strip, light: [0, 0, 0, h], steps: 40 });
  threads(ctx, cloth, [0.3, 0.62].map((p, i) => ({ p, width: 1.5, colour: dye.trim, part: 0.8 - i * 0.25 })));
  const sheen = ctx.createLinearGradient(w * 0.25, 0, w * 0.95, 0);
  for (const [at, part] of [[0, 0], [0.45, 0.13], [1, 0]] as const) sheen.addColorStop(at, veil("#ffffff", part));
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h * 0.48);
  ctx.fillStyle = veil("#ffffff", 0.7);
  ctx.fillRect(0, 0, w, 1.5);
  ctx.fillStyle = veil("#030818", 0.4);
  ctx.fillRect(0, h - 1.5, w, 1.5);
}

/** What stands on a side's own colour takes the letters that hold there. */
export const onStrip = (side: SideNo | null | undefined) => ({ "--on": `var(--air-side${side ?? 0}-strip-on)`, "--soft": `var(--air-side${side ?? 0}-strip-soft)` }) as CSSProperties;

const Bat = () => (
  <svg viewBox="-14 -14 28 28" className={css.bat} aria-hidden="true">
    <path transform="rotate(38)" d="M-1.7-12.6q0-1.2 1.7-1.2t1.7 1.2V-5.2q.3 1.6 2 2.2V10.6q0 2.6-3.7 2.6T-3.7 10.6V-3q1.7-.6 2-2.2z" fill="currentColor" />
  </svg>
);

const DIGITS = /^[\d.,\-+*]+$/;
const SIZE = { name: [32, 28], text: [26, 24], figure: [38, 31], quiet: [29, 26] } as const;

function Cell({ column: { id, kind, align }, row, dense }: { column: TableColumn; row: TableRow; dense: boolean }) {
  const value = row.cells[id];
  if (value === null || value === undefined || value === "") return null;
  const size = SIZE[kind][dense ? 1 : 0];
  if (kind === "name" || kind === "text") {
    return (
      <Narrow forms={value as Forms} size={size} least={dense ? 22 : 24} wide={92} narrow={75} className={css.words} style={{ textAlign: align }}>
        {(text) => (id === "how" ? <Told text={text} /> : text)}
      </Narrow>
    );
  }
  const text = String(value);
  return <span style={{ fontSize: size }}>{DIGITS.test(text) ? <Figures text={text} /> : text}</span>;
}

export const Table: LookParts["Table"] = ({ label, columns, rows, dense = false }) => {
  const air = useAir();
  const ref = useRef<HTMLDivElement>(null);
  const { width, left, right, before, after, head } = useReach(ref);
  const headed = columns.some((c) => c.label);
  const height = rowHeight(rows.length, dense ? 56 : 72);
  const template = { gridTemplateColumns: gridColumns(columns), columnGap: dense ? 12 : 16 };
  const wide = Math.ceil(width + before + after);
  const marks = rows.some((r) => r.mark);
  // Room for the bat before a name, for the folds of a strip, and after numbers that end right before it.
  const inset = (c: TableColumn, i: number) => (c.kind !== "name" ? undefined : marks ? 34 : i ? (columns[i - 1]!.align === "right" ? 24 : 0) : left ? 0 : 12);
  return (
    <div ref={ref} role="table" aria-label={label} className={css.table} data-dense={dense ? "" : undefined} style={{ marginTop: headed ? -head : undefined, "--before": `${before}px`, "--after": `${after}px`, "--step": `${Math.min(30, 330 / rows.length)}ms` } as CSSProperties}>
      {headed && (
        <div role="row" className={css.head} style={template}>
          {columns.map((c, at) => (
            <span key={c.id} role="columnheader" aria-label={c.says} data-kind={c.kind} data-own={/^\d/.test(c.label) ? "" : undefined} style={{ textAlign: c.align, paddingLeft: inset(c, at) }}>
              {c.label}
            </span>
          ))}
        </div>
      )}
      {rows.map((row, i) => (
        <div key={row.id} role="row" data-tone={row.tone} className={css.row} style={{ ...template, height, "--no": i, ...(row.tone === "now" && onStrip(row.side)) } as CSSProperties}>
          {row.tone === "now" && width > 0 && <Painted x={-before} width={wide} height={height} paint={paintEnamel} from={{ x: -before, w: wide, h: height, dye: air.side(row.side ?? null), left, right }} className={css.strip} />}
          {columns.map((c, at) => (
            <span key={c.id} role="cell" data-kind={c.kind} className={css.cell} style={{ justifyContent: c.align === "right" ? "flex-end" : c.align, paddingLeft: inset(c, at) }}>
              {c.kind === "name" && row.mark && <Bat />}
              {c.kind === "name" && row.crest && <Medal team={row.crest} size={Math.min(dense ? 42 : 50, height - 6)} />}
              <Cell column={c} row={row} dense={dense} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
};

/** Between two names: the S in small. */
const BETWEEN = " / ";

/** Under a table, to the foot of its sheet: who is still to come. */
export const Names: LookParts["Names"] = ({ label, names }) => {
  const ref = useRef<HTMLDivElement>(null);
  const { before, after, foot } = useReach(ref);
  return (
    <div ref={ref} className={css.names} style={{ margin: `0 ${-after}px ${-foot}px ${-before}px`, padding: `0 ${after}px 0 ${before}px` }}>
      <span className={css.label}>{label}</span>
      <Narrow forms={namesInLine(names).map((line) => line.join(BETWEEN))} size={27} least={23} wide={90} narrow={75} className={css.waiting}>
        {(text) =>
          text.split(BETWEEN).map((name, i) => (
            <span key={i}>
              {i > 0 && <Rule h={30} lean={9} />}
              {name}
            </span>
          ))
        }
      </Narrow>
    </div>
  );
};
