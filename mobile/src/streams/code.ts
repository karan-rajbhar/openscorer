/** A code to scan as one shape: its dark squares, run by run. No phone code: tested from `src/lib/app-streams`. */
export const squaresPath = (rows: readonly string[]): string =>
  rows.map((row, y) => [...row.matchAll(/1+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`).join("")).join("");
