"use client";

/** Rows on pearl. Who is in now lies on enamel that is folded round the edges of the card. */
import { useContext, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import { gridColumns, rowHeight, type Forms, type TableColumn, type TableProps, type TableRow } from "../../parts";
import { Bat } from "../emblems";
import { Digits, Name } from "../letters";
import { useTheme } from "../theme";
import { OnCard } from "./card";
import { paintBand, paintLacquerBand, Under } from "./ground";
import { halved, hasRoom } from "./letters";
import { Face, SideMark } from "./marks";
import p from "./parts.module.css";

/** How far the enamel stands out over the edges of a card. */
const OUT = 14;
/** Between the texts at both ends of a row on a card of one table. */
const LINE = 1252;

/** What a name's column has of a row, px. */
function roomOf(columns: readonly TableColumn[], gap: number): number {
  const fixed = columns.reduce((all, column) => all + (column.width ?? 0), gap * (columns.length - 1));
  return (LINE - fixed) / columns.filter((column) => !column.width).length;
}

/** `room`: of a name, px. One that is too long for it takes two lines where the row is high enough. */
function Cell({ column: { id, kind }, row, height, letters, room }: { column: TableColumn; row: TableRow; height: number; letters: number; room: number }) {
  const cell = row.cells[id];
  if (cell === null || cell === undefined || cell === "") return null;
  if (kind === "text") return <Name forms={cell as Forms} max={Math.max(22, Math.round(letters * 0.82))} min={22} className={p.whole} />;
  if (kind === "name") {
    const [full = ""] = [cell as Forms].flat();
    const two = height >= 50 && !hasRoom(full, 22, room - (row.crest ? 106 : 0)) && halved(full);
    return (
      <>
        {row.crest && <SideMark team={row.crest} height={Math.min(46, height * 0.7)} />}
        {two ? (
          <span className={cn(p.whole, p.two)}>
            {two.map((line) => (
              <Name key={line} forms={line} max={24} min={22} />
            ))}
          </span>
        ) : (
          <Name forms={cell as Forms} max={letters} min={22} className={p.whole} />
        )}
      </>
    );
  }
  return (
    <>
      {kind === "figure" && row.mark && <Bat size={letters} className={p.bat} />}
      <Digits>{cell as string | number}</Digits>
    </>
  );
}

export function Table({ label, columns, rows }: TableProps) {
  const c = useTheme();
  const half = useContext(OnCard) === "wide";
  const height = rowHeight(rows.length, half ? 52 : 70);
  const letters = Math.min(half ? 27 : 33, Math.max(24, Math.round(height * 0.49)));
  const gap = half ? 14 : columns.length > 6 && !columns.some((column) => column.kind === "text") ? 14 : 28;
  const grid = { gridTemplateColumns: gridColumns(columns), columnGap: gap };
  const room = half ? Infinity : roomOf(columns, gap);
  // Two faces under each other keep to their rows.
  const near = rows.some((row, i) => row.person && rows[i + 1]?.person);
  // One accent: where nobody is in, it is the best one's.
  const accent = rows.some((r) => r.tone === "now") ? "now" : "best";
  return (
    <div role="table" aria-label={label} className={cn(p.table, half && p.half)} style={{ "--row": `${height}px`, "--letters": `${letters}px`, "--step": `${Math.min(0.03, 0.22 / rows.length)}s` } as CSSProperties}>
      {columns.some((column) => column.label) && (
        <div role="row" className={p.tableHead} style={grid}>
          {columns.map((column) => (
            <span key={column.id} role="columnheader" aria-label={column.says} data-align={column.align} data-kind={/\d/.test(column.label) ? "figure" : undefined}>
              {column.label}
            </span>
          ))}
        </div>
      )}
      {rows.map((row, i) => (
        <div key={row.id} role="row" data-tone={row.tone} className={p.row} style={{ ...grid, "--i": i } as CSSProperties}>
          {row.tone && <Under className={p.band} paint={row.tone === accent ? paintBand : paintLacquerBand} by={{ wraps: half ? 0 : OUT, c }} out={12} />}
          {row.person && <Face person={row.person} r={Math.round(near ? height * 0.49 : Math.min(46, height * 0.66))} className={p.rowFace} />}
          {columns.map((column) => (
            <span key={column.id} role="cell" data-kind={column.kind} data-align={column.align}>
              <Cell column={column} row={row} height={height} letters={letters} room={room} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
