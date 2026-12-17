/**
 * Spreadsheet files (CSV) that open cleanly in Excel and Google Sheets:
 * a byte order mark (names with accents), CRLF lines, quoted cells, and
 * text a spreadsheet would run as a formula kept as text.
 */

/**
 * One CSV cell. A text cell a spreadsheet would run as a formula (a name
 * starting with = + - @) is led by a tab, so it stays text.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text))
    text = `\t${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Byte order mark: tells Excel the file is UTF-8 (names with accents). */
export const CSV_BOM = String.fromCharCode(0xfeff);

/** A whole CSV from a header row and data rows. */
export function csvText(
  header: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>,
): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return `${CSV_BOM}${lines.join("\r\n")}\r\n`;
}
