/**
 * The producer's own graphics, which always win: what they have up, and what
 * that leaves of a turn of the show. All of it follows from the stored state,
 * so a page that has just been opened comes to the same. Pure.
 */

import { presentationCardAvailable } from "~/lib/overlay/card-data";
import { strapText } from "~/lib/overlay/strap-text";
import {
  pictureEndsAt,
  sceneAt,
  sceneOf,
  strapEndsAt,
  strapOnAir,
  type ClearableLayer,
} from "~/lib/overlay-state";
import { VIEWS, viewAvailable } from "../graphics";
import { STING_MS } from "../stings";
import type { Put, ShowInput, Turn } from "./types";

/** What waited longer for its place is left out: the match has gone on. */
export const LATE_MS = 10_000;
/** Less than this of a graphic would only flicker. */
export const WORTH_MS = 5_000;
/** How long an announced break is seen, before the first card and between them. */
export const NOTICE_MS = 15_000;
/** The last ball before a break may be written down after it was announced. */
const LAST_BALL_MS = 30_000;

const NOTICES = new Set<string>(["drinks", "rain_delay", "timeout", "innings_break", "15", "28"]);
const isNotice = (put: Put) => put.kind !== "card" && NOTICES.has(put.kind === "strap" ? put.strap.type : put.view);

const SIZE = new Map(VIEWS.map((v) => [v.id, v.size]));
export const isThird = (put: Put) => put.kind === "strap" || (put.kind === "view" && SIZE.get(put.view) === "third");

/** Whether it has the data it shows. */
export function hasData(put: Put, { state, match, snapshots, doc, ballsPerOver }: ShowInput): boolean {
  if (put.kind === "strap") return strapText(put.strap, state, ballsPerOver) !== null;
  if (put.kind === "card") return presentationCardAvailable(put.card, state, match);
  return viewAvailable(put.view, { state, match, snapshots, sponsors: doc?.scene.sponsors });
}

/** The card or view in the stored state, whether or not its time is up. */
function pictureOf(input: ShowInput, now = -Infinity): Put | null {
  const { card, view } = sceneAt(sceneOf({}, input.doc?.scene), now);
  const put: Put | null = card !== "none" ? { kind: "card", card } : view ? { kind: "view", view } : null;
  // An empty card is no picture. Without the match nobody can tell.
  return put && (input.match === undefined || hasData(put, input)) ? put : null;
}

/** What the producer has on air at `now`: a full picture hides a lower third. */
export function byHandAt(input: ShowInput, now: number): { full: Put | null; third: Put | null } {
  const picture = pictureOf(input, now);
  if (picture && !isThird(picture)) return { full: picture, third: null };
  const strap = strapOnAir(input.doc, now);
  // Its time is kept here: the look does not count it again.
  const put: Put | null = strap && { kind: "strap", strap: { ...strap, durationMs: -1 } };
  return { full: null, third: put && hasData(put, input) ? put : picture };
}

/**
 * When the producer said that play has stopped (rain, drinks, a time out), if
 * they left that up and no ball has come since: under a forgotten one play
 * goes on.
 */
export function announcedAt({ doc, state }: ShowInput): number | null {
  if (!doc) return null;
  const scene = sceneOf({}, doc.scene);
  const at =
    doc.strap && NOTICES.has(doc.strap.type) && strapEndsAt(doc) === null
      ? doc.strap.at
      : scene.view && NOTICES.has(scene.view) && pictureEndsAt(scene) === null
        ? doc.at
        : null;
  const ball = state.last_change_at ? Date.parse(state.last_change_at) : -Infinity;
  return at !== null && ball <= at + LAST_BALL_MS ? at : null;
}

interface Taken {
  from: number;
  until: number;
}

/** When the producer's own graphics have, or had, the picture. */
function takenByHand(input: ShowInput, third: boolean): Taken[] {
  const { doc } = input;
  if (!doc) return [];
  const announced = announcedAt(input);
  const own = (put: Put | null) => !!put && !(announced !== null && isNotice(put));
  const out: Taken[] = [];
  if (own(pictureOf(input))) {
    const until = pictureEndsAt(sceneOf({}, doc.scene)) ?? Infinity;
    // Since when is not stored, but for the latest command.
    out.push({ from: doc.at < until ? doc.at : -Infinity, until });
  }
  const strap: Put | null = doc.strap && { kind: "strap", strap: doc.strap };
  if (strap && own(strap) && hasData(strap, input)) {
    out.push({ from: doc.strap!.at, until: strapEndsAt(doc) ?? Infinity });
  }
  if (announced !== null) out.push({ from: announced, until: third ? Infinity : announced + NOTICE_MS });
  // Their event card ends a turn, too, and one that was due then comes after it.
  if (doc.cue) out.push({ from: doc.cue.at, until: doc.cue.at + STING_MS[doc.cue.kind] });
  return out;
}

/** The layers a producer takes off to be rid of it. */
export const layersOf = (put: Put): readonly ClearableLayer[] =>
  !isThird(put) ? ["card", "view"] : put.kind === "view" ? ["strap", "view"] : ["strap"];

/**
 * What a turn keeps beside the producer's own graphics: cut short by one, it
 * does not come back; it waits for one a little, else it is left out. Taken
 * off, it goes, and the next turn comes at its time.
 */
export function leftByHand(turn: Turn, input: ShowInput): Turn | null {
  const off = layersOf(turn.put).flatMap((layer) => {
    const at = input.doc?.cleared?.[layer];
    // With `?delay=` it may have been taken off where there is none, and comes here only now.
    return at !== undefined && at >= turn.from - input.delayMs && at < turn.until ? [{ from: at, until: Infinity }] : [];
  });
  let left: Turn | null = turn;
  for (const taken of [...off, ...takenByHand(input, isThird(turn.put))]) left = left && without(left, taken);
  return left;
}

function without(turn: Turn, { from, until }: Taken): Turn | null {
  if (until <= turn.from || from >= turn.until) return turn;
  if (from > turn.from) return { ...turn, until: from };
  return until - turn.from <= LATE_MS && turn.until - until >= WORTH_MS ? { ...turn, from: until } : null;
}
