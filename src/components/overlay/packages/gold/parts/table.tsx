"use client";

/** Rows of names and figures. Who is in, who bowls, who leads: their row stands out over the card's edges. */

import { memo, useContext, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import { gridColumns, rowHeight, type LookParts, type SideNo, type TableColumn, type TableProps, type TableRow } from "../../parts";
import { Fit, namesInLine } from "../../shared";
import { g, inkOf } from "../colours";
import { Crest } from "../crest";
import { Art, Bat, enamel, LEAN, slab } from "../draw";
import { Name } from "../letters";
import { Beyond } from "./card";
import { Between, ROOM } from "./figure";
import css from "./parts.module.css";

const STAR = "M0 -11L3.200 -3.7L11 -3.1L5 2.1L6.900 9.8L0 5.7L-6.9 9.8L-5 2.1L-11 -3.1L-3.2 -3.7Z";

interface BandProps {
  side: SideNo | null;
  best: boolean;
  mark: boolean;
  height: number;
  /** The coloured field at its beginning. */
  field: number;
}

const Band = memo(function Band({ side, best, mark, height: h, field }: BandProps) {
  const lean = Math.round(h * LEAN);
  const m = h / 2;
  return (
    <>
      <span className={css.lane} style={{ clipPath: `polygon(${lean}px 0, 100% 0, calc(100% - ${lean}px) 100%, 0 100%)` }} />
      <Art box={[-20, -4, field + 80, h + 8]}>
        {(pen) => (
          <>
            {pen.double(lean / 2, 0, h, -1, { w: 3, gap: 3.2, hair: 1.2 })}
            {best ? <path d={slab(lean / 2, field, 0, h, m)} fill={pen.down(0, h, [[0, g("metal-0")], [0.2, g("metal-2")], [0.55, g("metal-4")], [1, g("metal-5")]])} /> : enamel(pen, side, lean / 2, field, 0, h, m)}
            {[[2.5, 6], [12, 4], [19.5, 2.2]].map(([from, w]) => (
              <path key={from} d={slab(field + from!, field + from! + w!, 0, h, m)} fill={best ? g("metal-4") : inkOf(side)("glow")} />
            ))}
            {best && <path d={STAR} transform={`translate(${(lean / 2 + field) / 2} ${m})`} fill={g("on-gold")} />}
          </>
        )}
      </Art>
      <Art box={[0, -4, 60, h + 8]} className={css.laneEnd} style={{ left: "auto", right: -30 }}>
        {(pen) => pen.double(30 - lean / 2, 0, h, 1, { w: 3, gap: 3.2, hair: 1.2 })}
      </Art>
      {mark && <Bat className={css.bat} style={{ left: (lean / 2 + field) / 2 - 17, top: m - 17 }} />}
    </>
  );
});

function Cell({ column: c, row, size, height, apart }: { column: TableColumn; row: TableRow; size: number; height: number; apart: boolean }) {
  const cell = row.cells[c.id];
  const small = Math.max(23, Math.round(size * 0.8));
  return (
    <span role="cell" className={cn(css.cell, css[c.kind])} style={{ paddingLeft: apart ? 22 : undefined, justifyContent: c.align === "right" ? "flex-end" : c.align === "center" ? "center" : "flex-start" }}>
      {c.kind === "name" ? (
        <>
          {row.crest && <Crest team={row.crest} size={Math.min(56, height - 6)} />}
          <Name forms={(cell ?? "") as string} max={size} min={22} wide={84} />
        </>
      ) : c.kind === "text" ? (
        cell && <Fit forms={typeof cell === "number" ? String(cell) : cell} max={small} min={22} className={css.fill} style={{ textAlign: c.align }} />
      ) : (
        <span style={{ fontSize: c.kind === "figure" ? Math.round(size * 1.06) : Math.max(23, Math.round(size * 0.86)) }}>{cell}</span>
      )}
    </span>
  );
}

/** The field of a row that stands out has its room outside the table, or, where another table is beside it, before the names. */
const insetOf = ({ left }: { left: number }) => (left < 40 ? 54 : 0);

export function Table({ label, columns, rows, dense }: TableProps) {
  const beyond = useContext(Beyond);
  const height = rowHeight(rows.length, dense ? 54 : 68);
  const size = Math.max(23, Math.min(36, Math.round(height * 0.57)));
  const inset = insetOf(beyond);
  const field = inset ? 36 : 51;
  const grid: CSSProperties = { gridTemplateColumns: gridColumns(columns), paddingLeft: inset, columnGap: inset ? 10 : 16 };
  const step = Math.min(34, 330 / rows.length);
  // A number at its column's end comes near to the name after it.
  const apart = (i: number) => i > 0 && columns[i - 1]!.align === "right" && !columns[i]!.align;
  return (
    <div role="table" aria-label={label} className={css.table}>
      {columns.some((c) => c.label) && (
        <div role="row" className={css.heads} style={grid}>
          {columns.map((c, at) => (
            <span key={c.id} role="columnheader" aria-label={c.says} className={cn(c.label.length > 2 && css.word)} style={{ textAlign: c.align, paddingLeft: apart(at) ? 22 : undefined }}>
              {c.label}
            </span>
          ))}
        </div>
      )}
      {rows.map((r, i) => (
        <div key={r.id} role="row" data-tone={r.tone} className={cn(css.row, r.tone ? css.on : i % 2 === 0 && css.lighter)} style={{ ...grid, height, "--at": `${Math.round(200 + i * step)}ms`, "--left": `${-beyond.left}px`, "--right": `${-beyond.right}px` } as CSSProperties}>
          {r.tone && (
            <span aria-hidden="true" className={css.band}>
              <Band side={r.side ?? null} best={r.tone === "best"} mark={!!r.mark} height={height - 6} field={field} />
            </span>
          )}
          {columns.map((c, at) => (
            <Cell key={c.id} column={c} row={r} size={size} height={height} apart={apart(at)} />
          ))}
        </div>
      ))}
    </div>
  );
}

export const Names: LookParts["Names"] = ({ label, names }) => {
  const inset = insetOf(useContext(Beyond));
  const lines = namesInLine(names);
  return (
    <p className={css.names} style={{ paddingLeft: inset }}>
      <span>{label}</span>
      <Fit forms={lines.map((line) => line.join(ROOM))} max={30} min={23} className={css.fill}>
        {(form) => <Between parts={lines[form]!} />}
      </Fit>
    </p>
  );
};
