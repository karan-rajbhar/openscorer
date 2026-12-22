/** Marks that turn the text after them around, and letters that show nothing. */
const UNSEEN =
  /[\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u2800\u3164\ufeff\uffa0]+/g;

/**
 * A person's name as it is shown: one space between words, and nothing that
 * cannot be seen. "" when nothing is left. Joiners stay: they shape Hindi
 * letters and emoji.
 */
export function cleanName(name: string): string {
  const text = name
    .replace(UNSEEN, "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim();
  return /[^\s\u200c\u200d]/.test(text) ? text : "";
}
