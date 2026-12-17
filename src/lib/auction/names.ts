/** The most names one pasted list may hold. */
export const MAX_PASTED_NAMES = 200;

/** Numbering or a bullet in front of a name: "1.", "12)", "-", "•". */
const LEAD = /^\s*(?:\d+\s*[.):-]?|[-*•·–—])\s*/;

/**
 * The names in a pasted list, as people send them in a chat: one on each
 * line or separated by commas, with numbering and bullets dropped. A name
 * given twice is kept once, and what is too short to be a name is left out.
 */
export function namesFrom(text: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const piece of text.split(/[\n,;]+/)) {
    const name = piece.replace(LEAD, "").replace(/\s+/g, " ").trim();
    const key = name.toLowerCase();
    if (name.length < 2 || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}
