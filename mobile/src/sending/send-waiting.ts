/**
 * Sends the balls scored without signal while their match is not open: from
 * another page of the app, or with the app closed (`./background`). The
 * sending itself is the scoring page's own (`flushPendingActions`: same
 * route, same ids, same not-saved list). Here is only which match, in which
 * order, and when to stop. No phone code, so that it can be tested
 * (`src/lib/app-sending`).
 */

import {
  cacheConfirmedState,
  clearMatchCache,
  getConfirmedState,
  hasMatchCache,
  noteSentElsewhere,
  wasScorer,
} from "~/lib/offline-match-cache";
import {
  flushPendingActions,
  getDeadLetterCount,
  getPendingActions,
  getPendingCount,
  matchesWithPendingActions,
  postReplayBatch,
  refusedHeadAction,
  setSavedUnread,
  type ReplayTransport,
} from "~/lib/offline-queue";
import { onQueueFree, ownerOf, sendUnowned } from "~/lib/queue-owner";

export interface Phone {
  /** Who is signed in; null: nobody, undefined: not known in time. */
  person(): Promise<string | null | undefined>;
  online(): boolean;
  /** The app is in the background, and so is any scoring page in it. */
  hidden(): boolean;
  /** The phone wants its time back: nothing new is started. */
  timeUp(): boolean;
  /** The match as the server has it now, to reopen it from without signal. */
  read(matchId: string): Promise<{ snapshot: unknown; base: unknown } | null>;
  /** Tells the scorer, who is not looking, that some balls were refused. */
  tellRefused(): Promise<void>;
}

/** How a round ended. `noReply`: worth another try soon. */
export interface Round {
  noReply: boolean;
}

/** Matches with balls waiting that `person` scored, the longest wait first. */
function waitingFor(person: string): string[] {
  const since = (id: string) => getPendingActions(id)[0]?.enqueuedAt ?? 0;
  return [...matchesWithPendingActions()]
    .filter((id) => wasScorer(id, person))
    .sort((a, b) => since(a) - since(b));
}

/** Whether the phone should wake the app later, to send what is waiting. */
export async function isWorthWaking(phone: Phone): Promise<boolean> {
  if (matchesWithPendingActions().size === 0) return false;
  const person = await phone.person();
  return person === undefined || (person !== null && waitingFor(person).length > 0);
}

let running: Promise<Round> | null = null;
let askedAgain = false;

/**
 * One round over every match. A call during one shares it, and has another
 * follow: it may be past a match whose page has closed since.
 */
export function sendWaiting(phone: Phone): Promise<Round> {
  askedAgain = running !== null;
  running ??= (async () => {
    let round = await sendAll(phone);
    while (askedAgain && !round.noReply) {
      askedAgain = false;
      round = await sendAll(phone);
    }
    return round;
  })().finally(() => (running = null));
  return running;
}

/** A batch not sent: the queue stays as it was, as if this was never tried. */
const NOT_SENT = { ok: false, status: 0, code: "not_sent", message: "Not from here, not now" } as const;

/** The scoring page's own request, unless it is no longer ours to make. */
function requestFor(matchId: string, person: string, phone: Phone, tooLate: Promise<never>): ReplayTransport {
  return async (batch) => {
    const same = (await phone.person()) === person;
    if (!same || phone.timeUp() || ownerOf(matchId)) return NOT_SENT;
    const out = await Promise.race([postReplayBatch(batch), tooLate]);
    // Before they leave the queue (see there).
    if (out.ok && out.response.results.some((r) => r.status !== "failed")) {
      noteSentElsewhere(matchId);
      // What its page had yet to read back went with that older copy.
      setSavedUnread(matchId, []);
    }
    return out;
  };
}

/** The last send got no answer, so the server may or may not have it. */
function isUnanswered(matchId: string): boolean {
  const head = getPendingActions(matchId)[0];
  return Boolean(head?.sentAt && !head.refused);
}

type End = "done" | "no reply" | "stop";

async function sendMatch(matchId: string, person: string, phone: Phone): Promise<End> {
  // No reply is asked after once more at once: the server knows only the
  // last ids of a match, and another phone may be scoring it meanwhile.
  for (const last of [false, true]) {
    const send = sendUnowned(matchId, (tooLate) =>
      flushPendingActions(matchId, requestFor(matchId, person, phone, tooLate)),
    );
    // Its page is open: that one sends.
    if (!send) break;
    const res = await send;
    if (res.errorCode === "not_authenticated") return "stop";
    if (res.errorCode || res.failed === 0 || !isUnanswered(matchId)) break;
    if (last) return "no reply";
  }
  return "done";
}

/**
 * The copy the match reopens from without signal is from before these balls
 * left the queue. Its page, if it opened meanwhile, has a newer one.
 */
async function renewCopy(matchId: string, refused: boolean, phone: Phone): Promise<void> {
  if (ownerOf(matchId) || isUnanswered(matchId)) return;
  let opened = false;
  const stop = onQueueFree(() => (opened = true));
  const now = await phone.read(matchId).catch(() => null);
  stop();
  if (opened || ownerOf(matchId)) return;
  if (now) {
    // It holds also what the page itself sent as it closed. The older copy
    // goes first, so that the app may end at any line of this.
    noteSentElsewhere(matchId);
    setSavedUnread(matchId, []);
    cacheConfirmedState(matchId, now);
  }
  // It would reopen as the page last showed it, with the refused balls.
  else if (refused && !(await getConfirmedState(matchId))) await clearMatchCache(matchId);
}

async function sendAll(phone: Phone): Promise<Round> {
  const round: Round = { noReply: false };
  if (matchesWithPendingActions().size === 0) return round;
  const person = await phone.person();
  if (!person || !phone.online()) return round;
  const changed = new Map<string, boolean>();
  let anyRefused = false;
  for (const matchId of waitingFor(person)) {
    if (phone.timeUp() || (await phone.person()) !== person) break;
    const had = { waiting: getPendingCount(matchId), notSaved: getDeadLetterCount(matchId) };
    const page = ownerOf(matchId);
    let end: End = "done";
    if (!page) end = await sendMatch(matchId, person, phone);
    // In front, a page hears of the connection itself. In the background it
    // sleeps until the phone wakes the app, for this.
    else if (phone.hidden()) await page()?.catch(() => undefined);
    const refused = getDeadLetterCount(matchId) > had.notSaved;
    anyRefused ||= refused;
    if (!page && getPendingCount(matchId) < had.waiting) changed.set(matchId, refused);
    round.noReply = end === "no reply";
    if (end !== "done") break;
  }
  if (anyRefused && phone.hidden()) await phone.tellRefused().catch(() => undefined);
  for (const [matchId, refused] of changed) await renewCopy(matchId, refused, phone);
  return round;
}

/**
 * Before a change that must come after everything scored here: has what waits
 * for a match sent now, by its scoring page if that is open, else by `sendAll`.
 */
export async function sendFirst(matchId: string, sendAll: () => Promise<unknown>): Promise<"sent" | "waiting" | "refused"> {
  const before = getDeadLetterCount(matchId);
  if (getPendingCount(matchId) > 0) await (ownerOf(matchId)?.() ?? sendAll());
  if (getDeadLetterCount(matchId) > before || refusedHeadAction(matchId)) return "refused";
  return getPendingCount(matchId) > 0 ? "waiting" : "sent";
}

/**
 * After a change made here, but not by scoring: every ball is refused as long
 * as it names whoever was replaced. The open scoring page has read the match
 * again when this is done. With none open, the copy it would open from
 * without signal is renewed, and nobody waits for that.
 */
export async function readAgain(matchId: string, phone: Phone): Promise<void> {
  const page = ownerOf(matchId);
  if (page) await page({ read: true });
  else if (await hasMatchCache(matchId)) void renewCopy(matchId, false, phone);
}
