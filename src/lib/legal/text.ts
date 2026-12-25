/**
 * What the terms (`terms.ts`), the privacy policy (`privacy.ts`) and the
 * contact page (`contact.ts`) are made of: one text for the site and the app,
 * each draws it with its own pieces.
 * Whoever changes what we collect, keep or show changes the text with it, and
 * the day below.
 */

export const SUPPORT_EMAIL = "support@openscorer.in";

/**
 * Who looks after complaints: the Grievance Officer, whom India's rules for
 * sites and apps (IT Rules 2021, rule 3(2)) want by name, with where to write,
 * one step from Home at most. The footer and More show it.
 */
export const OFFICER = "Karan Rajbhar";

/** The day the texts last changed, as it stands at their top. */
export const LAST_CHANGED = "26 December 2026";

/**
 * One more when something changes that people have to say yes to again:
 * everybody is asked once more. Not for a clearer sentence.
 */
export const TERMS_VERSION = 1;

/** Under each "Continue with Google". */
export const BY_CONTINUING =
  "By continuing you accept the [Terms](/terms) and the [Privacy policy](/privacy).";

export interface LegalText {
  title: string;
  lead: string;
  sections: {
    title: string;
    /** Paragraphs, and lists of them. "[words](where)" is a link. */
    body: (string | string[])[];
  }[];
}

/** A paragraph in pieces: words, and links to a page of ours or to our mail. */
export const piecesOf = (
  text: string,
): (string | { words: string; to: string })[] =>
  text
    .split(/(\[[^\]]+\]\([^)]+\))/)
    .filter(Boolean)
    .map((piece) => {
      const [, words, to] = /^\[(.+)\]\((.+)\)$/.exec(piece) ?? [];
      return words && to ? { words, to } : piece;
    });
