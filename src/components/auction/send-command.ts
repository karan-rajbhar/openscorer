import {
  AUCTION_COMMAND_PATH,
  AUCTION_PROTOCOL_VERSION,
  type CommandReply,
  type CommandStatus,
} from "~/lib/auction/protocol";
import type { AuctionAction } from "~/lib/auction/types";
import { noteRoundTrip } from "~/lib/connection-keeper";

export type SendResult =
  | { ok: true; status: CommandStatus }
  | { ok: false; code: string; message: string };

/** How long one try may take before it counts as unanswered. */
export const COMMAND_TIMEOUT_MS = 8_000;
/** Tries per command; a retry repeats the same id, so it is applied once. */
export const COMMAND_TRIES = 3;

const NO_CONNECTION: SendResult = {
  ok: false,
  code: "no_connection",
  message: "No answer from the server. Check the signal, then try again",
};

/** An answer that is not the route's: trying again will not help. */
const UNREADABLE: SendResult = {
  ok: false,
  code: "unreadable",
  message: "The server did not understand that. Reload the page and try again",
};

/**
 * An id for one request (a command, a new player): random, and the same
 * for every try of it. `randomUUID` is missing outside secure contexts.
 */
export function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `c-${Date.now()}-${Math.round(Math.random() * 1e9)}`;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One try; null when it went unanswered (no whole reply, a timeout, a 5xx). */
async function tryOnce(body: string): Promise<SendResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), COMMAND_TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    const res = await fetch(AUCTION_COMMAND_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body,
      signal: controller.signal,
    });
    // The connection was in use, and how long the answer took: for whoever
    // keeps it from idling.
    noteRoundTrip(startedAt, Date.now());
    if (res.status >= 500) return null;
    let reply: CommandReply | null = null;
    try {
      reply = (await res.json()) as CommandReply;
    } catch (err) {
      // Cut off while it was read (the signal went, or the phone slept and
      // the timer went off on waking): unanswered, so it is sent again.
      if (!(err instanceof SyntaxError)) return null;
      // Not the route's answer (a proxy's page, a deploy in between).
    }
    if (reply && "ok" in reply) return { ok: true, status: reply.status };
    if (reply && "error" in reply) return { ok: false, ...reply.error };
    return UNREADABLE;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends one command to the auction (`POST /api/auction/command`), against
 * the state the screen shows (`rev`). A try that goes unanswered is sent
 * again under the same id: on a weak signal the first one may have landed
 * with only its reply lost, and the server then answers "already done"
 * instead of doing it twice.
 */
export async function sendAuctionCommand(
  auctionId: string,
  action: AuctionAction,
  rev: number,
): Promise<SendResult> {
  const body = JSON.stringify({
    v: AUCTION_PROTOCOL_VERSION,
    auctionId,
    command: { ...action, id: newRequestId(), rev },
  });
  for (let attempt = 0; attempt < COMMAND_TRIES; attempt += 1) {
    if (attempt > 0) await wait(400 * attempt);
    const result = await tryOnce(body);
    if (result) return result;
  }
  return NO_CONNECTION;
}
