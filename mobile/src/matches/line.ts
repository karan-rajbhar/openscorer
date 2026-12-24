import { EMULATOR_PORTS, firebaseEmulatorHost, useFirebaseEmulators } from "~/lib/firebase/config";
import { isPageHidden } from "~/lib/page-visibility";
import { addListener, send } from "../bridge/signals";

/**
 * Whether anything comes over the line that live scores come by. A listener
 * hears at once that the phone has no network. That one carries nothing
 * (four bars at a full ground) it notices after minutes: so while a live
 * score is in front, the database's computer is asked now and then whether
 * it answers, with the same kind of request and so over the same connection.
 * That reads nothing.
 */
const HOST = useFirebaseEmulators ? `http://${firebaseEmulatorHost}:${EMULATOR_PORTS.firestore}/` : "https://firestore.googleapis.com/";
const EVERY_MS = 10_000;
/** When it did not answer. */
const AGAIN_MS = 3_000;
/** An answer that takes longer is none. */
const LATE_MS = 5_000;
/** One that fails sooner found a connection that the other side had closed meanwhile. The next question has a new one. */
const AT_ONCE_MS = 1_000;

const watchers = new Set<() => void>();
const tell = () => watchers.forEach((changed) => changed());
/** How often in a row it did not answer. */
let missed = 0;
let next: ReturnType<typeof setTimeout> | undefined;
let asked: XMLHttpRequest | undefined;

export const lineDown = (): boolean => missed > 0 || !navigator.onLine;

function rest(): void {
  clearTimeout(next);
  const before = asked;
  asked = undefined;
  before?.abort();
}

function look(again = false): void {
  rest();
  // Without a network the phone says itself when there is one again.
  if (!watchers.size || isPageHidden() || !navigator.onLine) return;
  const question = (asked = new XMLHttpRequest());
  const since = Date.now();
  question.open("HEAD", HOST);
  question.timeout = LATE_MS;
  question.onloadend = () => {
    if (asked !== question) return;
    if (!question.status && !again && Date.now() - since < AT_ONCE_MS) return look(true);
    const before = missed;
    // Any answer will do. This one is "not found".
    missed = question.status ? 0 : before + 1;
    next = setTimeout(look, missed ? AGAIN_MS : EVERY_MS);
    if (!missed === !before) return;
    tell();
    // After a longer silence the listeners would let up to a minute go by before they try again.
    if (before > 2) send("online");
  };
  question.send();
}

addListener("offline", tell);
addListener("online", () => { tell(); look(); });
addListener("visibilitychange", () => look());

/** Something has just come over it: it carries, whatever the last question said. */
export function cameThrough(): void {
  if (!missed) return;
  missed = 0;
  rest();
  next = setTimeout(look, EVERY_MS);
  tell();
}

/** Told when `lineDown` changes. Asks only while somebody wants to know. */
export function watchLine(changed: () => void): () => void {
  if (!watchers.size) {
    rest();
    // Not at once: what is shown has just come over this line.
    next = setTimeout(look, missed ? 0 : EVERY_MS);
  }
  watchers.add(changed);
  return () => {
    watchers.delete(changed);
    if (watchers.size) return;
    rest();
    // It holds from a card to its match. After that nobody knows.
    next = setTimeout(() => { missed = 0; }, EVERY_MS);
  };
}
