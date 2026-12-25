import type { Innings } from "~/lib/match-types";

export type Id = string | null | undefined;
export type Seats = readonly [string | null, string | null];
export type Known = {
  batting_performances?: readonly { user_id: string; batting_position?: number | null }[] | null;
  partnerships?: Innings["partnerships"] | null;
  lone_batter_id?: string | null;
};
export type Faced = { batsman_id?: string | null; non_striker_id?: string | null };

const LAST = Number.MAX_SAFE_INTEGER;

/** Whether whoever faces bats on alone (`last_man_stands`): the other end is empty, and nobody is awaited there. */
export const isAlone = (
  innings: Pick<Known, "lone_batter_id"> | null | undefined,
  strikerId: Id,
): boolean => Boolean(strikerId) && innings?.lone_batter_id === strikerId;

/**
 * The two at the crease in the rows they are shown in: a batter keeps their
 * row for as long as they are in, and a new one takes the row of whoever
 * left. Only the mark of the strike moves. (By batting position alone the
 * one who stays would jump up a row when the other is out.)
 *
 * `thisOver`: its balls, for a stand the server has not heard of yet.
 * `shown`: the rows as they are on the screen, which then hold without any
 * history (scoring without signal leaves none).
 */
export function creaseOrder(
  innings: Known | null | undefined,
  strikerId: Id,
  nonStrikerId: Id,
  thisOver: readonly Faced[] = [],
  shown: Seats | null = null,
): Seats {
  // The row under whoever bats on alone says so.
  if (!nonStrikerId && isAlone(innings, strikerId)) return [strikerId ?? null, null];
  const place = new Map((innings?.batting_performances ?? []).map((b) => [b.user_id, b.batting_position || LAST]));
  const byPlace = (a: string, b: string) => (place.get(a) ?? LAST) - (place.get(b) ?? LAST) || (a < b ? -1 : 1);

  let seats: Seats = shown ?? [null, null];
  const seat = (...pair: Id[]) => {
    const [first, second] = seats.map((id) => (id && pair.includes(id) ? id : null));
    const coming = pair.filter((id): id is string => Boolean(id) && id !== first && id !== second).sort(byPlace);
    seats = [first ?? coming.shift() ?? null, second ?? coming.shift() ?? null];
  };

  if (shown) {
    seat(strikerId, nonStrikerId);
    return seats;
  }
  const stands = (innings?.partnerships ?? []).map((p) => [p.batsman1_id, p.batsman2_id] as const);
  const known = new Set(stands.map(pairKey));
  for (const pair of stands) seat(...pair);
  for (const { batsman_id: a, non_striker_id: b } of thisOver) {
    if (a && b && !known.has(pairKey([a, b]))) seat(a, b);
  }
  seat(strikerId, nonStrikerId);
  return seats;
}

const pairKey = (pair: readonly string[]) => [...pair].sort().join("|");

/** Whether the striker's row is the upper one (also while either is yet to be chosen). */
export function strikerIsFirst([first, second]: Seats, strikerId: Id, nonStrikerId: Id): boolean {
  return first ? first === strikerId : second ? second === nonStrikerId : true;
}
