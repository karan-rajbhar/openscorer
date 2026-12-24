import { cleanName } from "~/lib/person-name";

/** The most names one pasted list may hold. */
export const MAX_PASTED_NAMES = 200;

/**
 * What a chat puts before each of several messages copied together:
 * "[24/12, 6:45 pm] Asha:", "24/12/25, 18:45 - Asha:". Without a time in
 * the brackets it is a number: "[1] Asha: Bowler".
 */
const SENDER =
  /^\s*(?:\[[^\]\n]*\d[:.]\d\d[^\]\n]*\]|\d+[/.-]\d+[/.-]\d+,[^\n-]*-)[^:\n]*:/gm;
/** Ticks, hearts, the stars of bold text. A hand has its colour with it, and the last two of the first part draw a sign in colour or in a box. */
const SIGNS =
  /[\p{So}\u{1f3fb}-\u{1f3ff}*~\ufe0f\u20e3]+|(?:^|[^\S\n])_+|_+(?![\p{L}\p{N}])/gmu;
/** What a team's list says beside a name, and nobody is called. Anything else stays: it may tell two people apart. */
const NOTE =
  "(?:v?c|wk|(?:vice[ -]?)?captain|(?:wicket[ -]?)?keepers?|bats?m[ae]n|batters?|bowlers?|all[ -]?rounders?|paid|confirmed|yes)";
const NOTES = `${NOTE}(?:[\\s&/,+]+${NOTE})*`;
/** "(C, WK)": looked for before the commas are. */
const IN_BRACKETS = new RegExp(`[([]\\s*${NOTES}\\s*[)\\]]`, "giu");
/** In a table it stands in a column of its own. */
const IN_A_COLUMN = new RegExp(`\\t(?=${NOTES}\\s*?(?:\\t|$))`, "gimu");
/** "Captain: ", "C - ", and "Name: " of a form. */
const AT_THE_START = new RegExp(
  `^(?:(?:player )?name|role|${NOTES})(?:\\s*:\\s*|\\s+[-–—]\\s*|[-–—]\\s+)`,
  "iu",
);
/** "- All rounder - paid", or a heading that is nothing else. */
const AT_THE_END = new RegExp(
  `(?:(?:^|\\s+[-–—:|]\\s*|[-–—:|]\\s+)${NOTES})+$`,
  "iu",
);
/** A heading between the names: "Bowlers:-". */
const HEADING = /:[\s-]*$/;
/** An email address or a link, and "Email id:" before it. */
const ADDRESS =
  /(?:e-?mail(?: id)?\W*)?(?:mailto:)?(?:[\w.+-]{1,64}@|https?:\/\/|www\.)\S+/giu;
/**
 * Wherever it stands and however it is written: as part of a name it would
 * be on a public page. "Mobile no." goes with it, and what follows is said
 * of the player, as after a dash.
 */
const PHONE =
  /(?:(?:(?:^|[^\p{L}\p{M}\p{N}.)]+)(?:phone|ph|mobile|mob|cell|contact|number|no))+[^\p{L}\p{N}]*|[^\p{L}\p{M}\p{N}.)]*)\p{N}(?:[^\p{L}\p{N}]*\p{N}){6,}[^\p{L}(]*/giu;
/** Numbering and bullets: whatever is before the first letter, and after the name. */
const BEFORE = /^[^\p{L}]+/u;
const AFTER = /[^\p{L}\p{M}\p{N}.)]+$/u;

/** Between two names. Some send a numbered list in one line. */
const BETWEEN = /[\n,;]+|\s+(?=\d{1,3}[.)]\s*\p{L})/u;

/** One name typed or pasted by itself, without what must not be on a public page. All else stays as it is. */
export function withoutContact(typed: string): string {
  // Cut first: an endless text is no name, and takes long to look through.
  const name = typed.slice(0, 200);
  const bare = name.replace(ADDRESS, " ").replace(PHONE, " ");
  return cleanName(bare === name ? name : bare.replace(AFTER, ""));
}

/** Each name by its lower case, as it stands first, with how often. */
function countNames(text: string): Map<string, { name: string; times: number }> {
  const all = new Map<string, { name: string; times: number }>();
  const list = text
    .replace(SENDER, "")
    .replace(SIGNS, " ")
    // One number, and not two names.
    .replace(/(\p{N}),(?=\p{N})/gu, "$1 ")
    .replace(IN_BRACKETS, " ")
    .replace(IN_A_COLUMN, " - ");
  for (const piece of list.split(BETWEEN).map(cleanName)) {
    if (HEADING.test(piece)) continue;
    const name = cleanName(
      piece
        .replace(ADDRESS, " - ")
        .replace(PHONE, " - ")
        .replace(BEFORE, "")
        .replace(AT_THE_START, "")
        .replace(AFTER, "")
        .replace(AT_THE_END, "")
        .replace(AFTER, ""),
    );
    if (name.length < 2) continue;
    const key = name.toLowerCase();
    const before = all.get(key);
    all.set(key, { name: before?.name ?? name, times: (before?.times ?? 0) + 1 });
  }
  return all;
}

/**
 * The names in a pasted list, as people send them in a chat: one on each
 * line or separated by commas, with numbering, bullets, headings and what
 * is said of a player ("(C)", "- bowler") dropped. A name given twice is
 * kept once, and what is too short to be a name is left out.
 */
export const namesFrom = (text: string): string[] =>
  [...countNames(text).values()].map(({ name }) => name);

/** Those kept once that stand there more often. They may be two people. */
export const twiceIn = (text: string): string[] =>
  [...countNames(text).values()]
    .filter(({ times }) => times > 1)
    .map(({ name }) => name);
