"use client";

/** Rows as plates that step along the lean, those who are live lit; and the quiet strip of names under them. */

import type { CSSProperties } from "react";
import { cn } from "~/lib/utils";
import { gridColumns, rowHeight, type Forms, type TableColumn, type TableProps, type TableRow } from "../../parts";
import { Fit } from "../../shared";
import { namesInLine } from "../../shared/fit";
import { Bat } from "../bar-parts";
import { Crest } from "../crest";
import look from "../electric.module.css";
import { Figures } from "../letters";
import css from "./parts.module.css";
import { Plate } from "./plate";

const GAP = 4;
const within = (least: number, v: number, most: number) => Math.round(Math.max(least, Math.min(most, v)));
const formsOf = (cell: Forms | number) => (typeof cell === "object" ? cell : [String(cell)]);

/** The letters for a plate of this height: from the picture's down to the smallest that reads. */
const sizesFor = (plate: number) => ({ name: within(23, plate * 0.6, 34), text: within(22, plate * 0.54, 27), figure: within(26, plate * 0.74, 42), quiet: within(23, plate * 0.56, 29) });

/** The whole words over the columns ("Runs", not "R"), where every single letter has the room for its word. */
function headsOf(columns: readonly TableColumn[]): string[] {
  const long = columns.map(({ says, width = 200 }) => (says && says.length * 12 < width ? says : null));
  const roomy = columns.every((c, i) => c.label.length !== 1 || long[i]);
  return columns.map((c, i) => (roomy || !c.label ? long[i] : null) ?? c.label);
}
const endOf = ({ align, kind }: TableColumn) => ({ left: "start", center: "center", right: "end" })[align ?? (kind === "name" || kind === "text" ? "left" : "right")];

function Cell({ column: c, row, sizes }: { column: TableColumn; row: TableRow; sizes: ReturnType<typeof sizesFor> }) {
  const cell = row.cells[c.id];
  const shared = { role: "cell", style: { justifyContent: endOf(c) } as CSSProperties };
  if (c.kind !== "name" && c.kind !== "text") {
    const main = c.kind === "figure";
    return (
      <span {...shared} className={cn(css.cell, main ? look.num : cn(look.lab, css.quiet))} style={{ ...shared.style, fontSize: main ? sizes.figure : sizes.quiet }}>
        {cell != null && <Figures>{String(cell)}</Figures>}
      </span>
    );
  }
  const who = c.kind === "name";
  // "c Shah b Khan" is a sentence; who is still in is called so.
  const called = who || row.tone === "now";
  // The bat after a name counts as a letter of it.
  const forms = formsOf(cell ?? "").map((form) => (who && row.mark ? `${form}\u2003` : form));
  return (
    <span {...shared} className={cn(css.cell, called ? look.name : cn(look.lab, css.quiet, css.said))}>
      {who && row.crest && <Crest team={row.crest} size={sizes.name * 1.45} style={{ flex: "none" }} />}
      <Fit forms={forms} max={who ? sizes.name : sizes.text} min={22} style={{ flex: "1 1 0" }}>
        {(i) => (
          <>
            {forms[i]!.trim()}
            {who && row.mark && (
              <i className={css.strike}>
                <Bat size={sizes.name / 32} />
              </i>
            )}
          </>
        )}
      </Fit>
    </span>
  );
}

export function Table({ label, columns, rows }: TableProps) {
  const pitch = rowHeight(rows.length, 72);
  const sizes = sizesFor(pitch - GAP);
  const heads = columns.some((c) => c.label) ? headsOf(columns) : null;
  return (
    <div role="table" aria-label={label} className={css.table} style={{ "--cols": gridColumns(columns), "--gap": `${pitch < 52 ? 10 : 16}px` } as CSSProperties}>
      {heads && (
        <div role="row" className={cn(css.row, css.heads, look.lab)} style={{ height: Math.min(40, pitch - GAP) }}>
          <Plate />
          {columns.map((c, i) => (
            <span key={c.id} role="columnheader" aria-label={c.says} className={css.cell} style={{ justifyContent: endOf(c), textTransform: /^\d/.test(heads[i]!) ? "none" : undefined }}>
              {heads[i]}
            </span>
          ))}
        </div>
      )}
      {rows.map((row, i) => (
        <div key={row.id} role="row" data-tone={row.tone} className={css.row} style={{ height: pitch - GAP, "--i": i } as CSSProperties}>
          <Plate kind={row.tone ? "lit" : "glass"} />
          {columns.map((c) => (
            <Cell key={c.id} column={c} row={row} sizes={sizes} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function Names({ label, names }: { label: string; names: readonly string[] }) {
  const lines = namesInLine(names);
  return (
    <p className={css.names}>
      <Plate className={css.waits} />
      <span className={cn(css.cell, look.lab)} style={{ fontSize: 22 }}>
        {label}
      </span>
      <Fit forms={lines.map((line) => line.join("\u2003\u2003"))} max={28} min={22} className={look.name} style={{ flex: "1 1 0" }}>
        {(i) =>
          lines[i]!.map((name, k) => (
            <span key={name}>
              {k > 0 && <i className={css.rule} style={{ height: "0.95em", margin: "0 calc(1em - 0.8px)", verticalAlign: "-0.12em" }} />}
              {name}
            </span>
          ))
        }
      </Fit>
    </p>
  );
}
