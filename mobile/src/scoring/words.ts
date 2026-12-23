/** What the scoring page's sheets and notes say. No phone code: tested with the site. */

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Without its full stop, to go on in a sentence of ours. */
const bare = (text: string) => text.trim().replace(/[.\s]+$/, "");

/**
 * What the server said no to and all that waits behind it. `pending` counts
 * the refused one too.
 */
export function refusedWords(what: string | null, why: string | null | undefined, pending: number): { title: string; text: string } {
  const behind = pending - 1;
  return {
    title: `“${what ?? "A change"}” was not saved`,
    text: [
      why ? `The server refused it: ${bare(why)}.` : "The server refused it.",
      behind > 0 ? `${count(behind, "change")} after it ${behind === 1 ? "waits" : "wait"} for this.` : null,
    ].filter(Boolean).join(" "),
  };
}

/** What letting the refused one go means. */
export const discardWords = (pending: number): string =>
  `It will not be on the scorecard.${pending > 1 ? " What you entered after it is sent now." : ""}`;

/** On the button of what only the server can do. */
export const NO_SIGNAL = "Needs a signal: try again later";
