import { isPageHidden } from "~/lib/page-visibility";
import { addListener } from "../bridge/signals";

/**
 * By how much the server's clock is ahead of the phone's. The seconds of an
 * auction run by the server's, and a phone's may be off by any number of them.
 *
 * No word of the server says it exactly, as each takes its time to get here.
 * But each says that it is no less than so much, and an answer to a question
 * also that it is no more. What all of them say together is close.
 */

/** In milliseconds, somewhere between the two. */
export interface Ahead {
  least: number;
  most: number;
}

/** An answer that takes longer is none. It may also have waited in a phone that slept. */
const LATE_MS = 8_000;

/** The server looked at its clock (`said`) after it was `asked` and before that was `heard`. */
export function byAnswer(said: number, asked: number, heard: number): Ahead | null {
  const took = heard - asked;
  return Number.isFinite(said) && took >= 0 && took <= LATE_MS ? { least: said - heard, most: said - asked } : null;
}

/** The server put its time on a change, some time before that was `heard`: a moment, or an hour. */
export const byChange = (stamp: number, heard: number): Ahead => ({ least: stamp - heard, most: Infinity });

/** What is known, with what was heard now. */
export function together(known: Ahead | null, now: Ahead): Ahead | null {
  // The first thing seen of an auction may be of ten minutes ago.
  if (!known) return Number.isFinite(now.most) ? now : null;
  const least = Math.max(known.least, now.least);
  const most = Math.min(known.most, now.most);
  // Both cannot be right any more: the phone's clock was set in between.
  return least <= most ? { least, most } : now;
}

/** Near enough for a clock that shows whole seconds. */
const NEAR_MS = 1_000;
/** A phone sets its clock right now and then. */
const EVERY_MS = 10 * 60_000;
const AGAIN_MS = 1_000;
const AGAIN_MAX_MS = 60_000;
/** A change that comes so late is asked about, though not each of them on a slow line. */
const LATE_CHANGE_MS = 5_000;
const LATE_EVERY_MS = 15_000;

/** When to ask next: soon while it is not known well enough, and less and less often if that does not help. */
export const askAgainMs = (known: Ahead | null, times: number): number =>
  known && known.most - known.least <= NEAR_MS ? EVERY_MS : Math.min(AGAIN_MAX_MS, AGAIN_MS * 2 ** (times - 1));

const watchers = new Set<() => void>();
let ahead: Ahead | null = null;
let next: ReturnType<typeof setTimeout> | undefined;
/** The question whose turn it is, and how many there were since the app came to the front. */
let turn = 0;
let asked = 0;
let askedAt = 0;

/** Null until it is known. The least of it: no phone then says that the time is up before it is. */
export const serverAhead = (): number | null => ahead && ahead.least;

function learn(now: Ahead): void {
  const before = serverAhead();
  ahead = together(ahead, now);
  if (serverAhead() !== before) watchers.forEach((changed) => changed());
}

async function question(): Promise<Ahead | null> {
  const from = Date.now();
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Of its own: `stop` does not reach the wait for a new sign-in, which comes first (`bridge/globals.ts`).
  const late = new Promise<null>((give) => {
    timer = setTimeout(() => { stop.abort(); give(null); }, LATE_MS);
  });
  const answer = fetch("/api/health", { cache: "no-store", signal: stop.signal })
    .then(async (res) => {
      const heard = Date.now();
      const { timestamp } = (await res.json()) as { timestamp?: string };
      return byAnswer(Date.parse(timestamp ?? ""), from, heard);
    })
    .catch(() => null);
  const said = await Promise.race([answer, late]);
  clearTimeout(timer);
  return said;
}

async function ask(): Promise<void> {
  clearTimeout(next);
  // Each of the three says when it is over, and then it goes on.
  if (!watchers.size || isPageHidden() || !navigator.onLine) return;
  const mine = ++turn;
  asked++;
  askedAt = Date.now();
  const said = await question();
  if (said) learn(said);
  if (mine === turn && watchers.size) next = setTimeout(() => void ask(), askAgainMs(said && ahead, asked));
}

function begin(): void {
  asked = 0;
  void ask();
}

addListener("online", begin);
addListener("visibilitychange", begin);

/** A change that has just come in. It makes what is known better, and never worse. */
export function heardChange(stamp: string): void {
  const now = Date.now();
  const change = byChange(Date.parse(stamp), now);
  if (!Number.isFinite(change.least)) return;
  learn(change);
  // Long on its way, or the phone's clock was set forward meanwhile: that only an answer tells.
  if (ahead && ahead.least - change.least > LATE_CHANGE_MS && now - askedAt > LATE_EVERY_MS) begin();
}

/**
 * Told when `serverAhead` changes. Asks only while somebody wants to know.
 * The question also renews the sign-in, and opens the connection that the
 * first bid takes.
 */
export function watchServerClock(changed: () => void): () => void {
  watchers.add(changed);
  if (watchers.size === 1) begin();
  return () => {
    watchers.delete(changed);
    if (!watchers.size) clearTimeout(next);
  };
}
