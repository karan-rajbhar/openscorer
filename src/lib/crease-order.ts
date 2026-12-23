import type { Innings } from "~/lib/match-types";

type Id = string | null | undefined;
type Seats = [string | null, string | null];
type Known = {
  batting_performances?: readonly { user_id: string; batting_position?: number | null }[] | null;
  partnerships?: Innings["partnerships"] | null;
};
type Faced = { batsman_id?: string | null; non_striker_id?: string | null };

const LAST = Number.MAX_SAFE_INTEGER;

/**
 * The two at the crease in the rows they are shown in: a batter keeps their
 * row for as long as they are in, and a new one takes the row of whoever
 * left. Only the mark of the strike moves. (By batting position alone the
 * one who stays would jump up a row when the other is out.)
 *
 * `thisOver`: its balls, for a stand the server has not heard of yet.
 */
export function creaseOrder(
  innings: Known | null | undefined,
  strikerId: Id,
  nonStrikerId: Id,
  thisOver: readonly Faced[] = [],
): Seats {
  const place = new Map((innings?.batting_performances ?? []).map((b) => [b.user_id, b.batting_position || LAST]));
  const byPlace = (a: string, b: string) => (place.get(a) ?? LAST) - (place.get(b) ?? LAST) || (a < b ? -1 : 1);

  let seats: Seats = [null, null];
  const seat = (...pair: Id[]) => {
    const [first, second] = seats.map((id) => (id && pair.includes(id) ? id : null));
    const coming = pair.filter((id): id is string => Boolean(id) && id !== first && id !== second).sort(byPlace);
    seats = [first ?? coming.shift() ?? null, second ?? coming.shift() ?? null];
  };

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
export function strikerIsFirst(...args: Parameters<typeof creaseOrder>): boolean {
  const [, strikerId, nonStrikerId] = args;
  const [first, second] = creaseOrder(...args);
  return first ? first === strikerId : second ? second === nonStrikerId : true;
}
