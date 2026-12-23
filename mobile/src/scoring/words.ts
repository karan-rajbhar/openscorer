/** What the scoring page's sheets and notes say. No phone code: tested with the site. */

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Without its full stop, to go on in a sentence of ours. */
const bare = (text: string) => text.trim().replace(/[.\s]+$/, "");

/**
 * What the server said no to and all that waits behind it. `pending` counts
 * the refused one too.
 */
export function refusedWords(named: string | null, why: string | null | undefined, pending: number) {
  const what = named ?? "This change";
  const behind = pending - 1;
  return {
    what,
    title: `"${what}" was not saved`,
    text: [
      why ? `The server refused it: ${bare(why)}.` : "The server refused it.",
      behind > 0 ? `${count(behind, "change")} after it ${behind === 1 ? "waits" : "wait"} for this.` : null,
    ].filter(Boolean).join(" "),
    /** What letting it go does for the rest. */
    after: behind > 0 ? "What you entered after it is sent now." : null,
  };
}

/** Done without a signal, by what the phone keeps and sends by itself. */
export const SENT_LATER = "Kept on this phone, and sent when there is a signal.";

/** On the button of what only the server can do. */
export const NO_SIGNAL = "Needs a signal: try again later";
