/**
 * Who sends the actions a match has queued on this device
 * (`~/lib/offline-queue`). While its scoring page is open, that page alone:
 * it keeps in memory what the server has applied and compares states, so an
 * action that left the queue behind its back would be missing from its
 * score. The phone app also sends with the page closed
 * (`mobile/src/sending`), and asks here first.
 *
 * Page and app run in one JavaScript world, on a phone woken in the
 * background too, so this module's memory is all they need to share.
 */

import type { QueuedAction } from "./offline-queue";

/** How long a page that opens waits for the reply to what is on its way. */
export const HAND_OVER_MS = 4_000;

/**
 * Has the page send its queue now, as it does by itself. `read`: and read the
 * match again, which was just changed on another page of the app.
 */
type Flush = (how?: { read: boolean }) => Promise<unknown> | undefined;

/**
 * An open scoring page; `uncovered`: another of its match, that lay over it,
 * has closed. `saved`: the server has an action, whichever page sent it.
 */
interface Page {
  flush: Flush;
  uncovered?: () => void;
  saved?: (action: QueuedAction) => void;
}

/** The open scoring pages, by match (one may be open twice, the last on top). */
const pages = new Map<string, Page[]>();
/** What is being sent with no page open, by match. */
const sending = new Map<string, { over: Promise<unknown>; hurry: () => void }>();
const freed = new Set<() => void>();

/** A scoring page of `matchId` is open; returns how to say it has closed. */
export function ownQueue(
  matchId: string,
  flush: Flush,
  uncovered?: () => void,
  saved?: (action: QueuedAction) => void,
): () => void {
  const page = { flush, uncovered, saved };
  pages.set(matchId, [...(pages.get(matchId) ?? []), page]);
  sending.get(matchId)?.hurry();
  return () => {
    const open = pages.get(matchId) ?? [];
    if (!open.includes(page)) return;
    const left = open.filter((p) => p !== page);
    if (left.length > 0) {
      pages.set(matchId, left);
      if (page === open.at(-1)) left.at(-1)!.uncovered?.();
      return;
    }
    pages.delete(matchId);
    for (const tell of freed) tell();
  };
}

/** How the open page of `matchId` sends its queue; undefined: none is open. */
export function ownerOf(matchId: string): Flush | undefined {
  return pages.get(matchId)?.at(-1)?.flush;
}

/** Tells the open page of `matchId` that the server has `action`; false: none is open. */
export function tellOwner(matchId: string, action: QueuedAction): boolean {
  const saved = pages.get(matchId)?.at(-1)?.saved;
  saved?.(action);
  return saved !== undefined;
}

/** Calls `listener` when a match's scoring page has closed. */
export function onQueueFree(listener: () => void): () => void {
  freed.add(listener);
  return () => void freed.delete(listener);
}

/** Whether something else sends a match's queue once its page has closed (the phone app). */
export const isSentWhenClosed = (): boolean => freed.size > 0;

/**
 * Sends for a match nobody has open; null (and `send` is not called) when
 * its page is, or when it is being sent already. `tooLate` rejects once a
 * page that opened has waited {@link HAND_OVER_MS}: `send` then gives up on
 * the reply, and the page sends the same ids again.
 */
export function sendUnowned<T>(
  matchId: string,
  send: (tooLate: Promise<never>) => Promise<T>,
): Promise<T> | null {
  if (pages.has(matchId) || sending.has(matchId)) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let giveUp: (why: Error) => void = () => undefined;
  const tooLate = new Promise<never>((_, reject) => (giveUp = reject));
  tooLate.catch(() => undefined);
  const run = send(tooLate).finally(() => {
    clearTimeout(timer);
    sending.delete(matchId);
  });
  sending.set(matchId, {
    over: run.catch(() => undefined),
    hurry: () => {
      timer ??= setTimeout(
        () => giveUp(new Error("No reply yet, and its scoring page is open")),
        HAND_OVER_MS,
      );
    },
  });
  return run;
}

/**
 * For a page that opens, before it reads the match: settles once nothing
 * else sends its queue, or a little after {@link HAND_OVER_MS}. Undefined
 * when nothing does (always, in a browser).
 */
export function sentElsewhere(matchId: string): Promise<unknown> | undefined {
  const now = sending.get(matchId);
  return (
    now &&
    Promise.race([
      now.over,
      new Promise((r) => setTimeout(r, HAND_OVER_MS + 50)),
    ])
  );
}
