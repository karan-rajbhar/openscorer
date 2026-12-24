import type { Answer, MyClaim } from "~/lib/claims/types";
import { once } from "../data/under-way";
import { isOver, keep, keepTrouble, keepYes, keptOf } from "./kept";

/**
 * Sees "That's me" through on a weak signal: the server moves some matches a
 * call, and a line can die in between. No phone code: tested in
 * `src/lib/app-claims`.
 */

type Move = (claimId: string) => Promise<Answer<MyClaim>>;

/** What is under way about one player, or one answer: nothing is sent twice (`once`). */
export const saying = (playerId: string) => `me ${playerId}`;
export const answering = (claimId: string) => `answer ${claimId}`;

/** Far more calls than anybody's matches take: a server that gets nowhere is not asked for ever. */
const MOST = 200;

/** A call that fails leaves every match whole; the next goes on from there. */
async function moveOn(claimId: string, move: Move, hear: (claim: MyClaim) => void): Promise<Answer<MyClaim>> {
  for (let calls = 1; ; calls++) {
    const answer = await move(claimId);
    if (answer.data) hear(answer.data);
    if (answer.data?.state !== "moving" || calls === MOST) return answer;
  }
}

/** "That's me", by name or by the link. How it stands is kept on the phone at every step. */
export async function sayIt(uid: string, ask: () => Promise<Answer<MyClaim>>, move: Move): Promise<Answer<MyClaim>> {
  const answer = await ask();
  if (answer.data) keep(uid, answer.data);
  if (answer.data?.state !== "moving") return answer;
  const { id } = answer.data;
  // They have their yes. Should the line die now, or the server stumble, `carryOn` moves the rest.
  const moved = await moveOn(id, move, (claim) => keep(uid, claim)).catch(() => null);
  if (moved?.error) keepTrouble(uid, id, moved.error);
  return moved?.data ? moved : answer;
}

/** What the server says of all that may pass ends so, and what is said of a line that died. Anything else is a no for good: it was taken back, they no longer run the team. */
export const mayPass = (why: string) => /try again/i.test(why);

/** A match goes on for hours, and what the server will not do now it will not do in half a minute. */
const PAUSE_MS = 5 * 60_000;
/** Not to be asked for again before then. */
const pausedUntil = new Map<string, number>();

/**
 * Goes on with what was cut off when the app was closed or the line died, and
 * looks whether a match is over that one waits for: one's own, and those one
 * said yes to, as who they are for may not open the app for days. True when
 * one of them came to its end.
 */
export async function carryOn(uid: string, move: Move, now = Date.now()): Promise<boolean> {
  const { mine, others } = keptOf(uid);
  const due = ({ id, state }: Pick<MyClaim, "id" | "state">) => (state === "moving" || state === "waits") && now >= (pausedUntil.get(id) ?? 0);
  let ended = false;
  const goOn = async (id: string, page: string, hear: (claim: MyClaim) => void, refused: (why: string) => void) => {
    const answer = await once(page, "move", () => moveOn(id, move, hear));
    // It is being sent just now.
    if (!answer) return;
    if (answer.data && isOver(answer.data)) ended = true;
    else pausedUntil.set(id, now + PAUSE_MS);
    if (answer.error !== null) refused(answer.error);
  };
  try {
    for (const { id, player } of mine.filter(due)) await goOn(id, saying(player.id), (claim) => keep(uid, claim), (why) => keepTrouble(uid, id, why));
    for (const { id } of others.filter(due)) {
      await goOn(id, answering(id), (claim) => keepYes(uid, id, claim.state), (why) => {
        // Not theirs to see through any more.
        if (!mayPass(why)) keepYes(uid, id, null);
      });
    }
  } catch {
    // No answer: the others would get none either. Another time.
  }
  return ended;
}
