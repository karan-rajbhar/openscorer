/** The most names one pasted list may hold. */
export const MAX_PASTED_NAMES = 200;

/** What a chat puts before each of several messages copied together: "[24/12, 6:45 pm] Asha:". */
const SENDER = /^\s*\[[^\]\n]*\][^:\n]*:/gm;
/** A heading between the names, also in a chat's bold: "Bowlers:". */
const HEADING = /:[\s*_~-]*$/;
/** At the end of a line. As part of a name it would stand on a public page. */
const PHONE = /[\s(+]*\d(?:[\s()-]*\d){6,}[^\p{L}]*$/u;
/** Numbering, bullets, ticks, the stars of bold text: whatever is before the first letter, and after the name. */
const BEFORE = /^[^\p{L}]+/u;
const AFTER = /[^\p{L}\p{M}\p{N}.)]+$/u;

/**
 * The names in a pasted list, as people send them in a chat: one on each
 * line or separated by commas, with numbering, bullets and headings
 * dropped. A name given twice is kept once, and what is too short to be a
 * name is left out.
 */
export function namesFrom(text: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const piece of text.replace(SENDER, "").split(/[\n,;]+/)) {
    if (HEADING.test(piece)) continue;
    const name = piece
      .replace(PHONE, "")
      .replace(BEFORE, "")
      .replace(AFTER, "")
      .replace(/\s+/g, " ");
    const key = name.toLowerCase();
    if (name.length < 2 || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}
