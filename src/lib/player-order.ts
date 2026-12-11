/**
 * One order for the lists of players people look through or pick from:
 * squads (the team page, the match's Squads, the scoring screen's Squads),
 * and the scoring screen's pickers inside their groups (yet to bat, fresh
 * bowlers, fielders...). A batting order set on the squad comes first (no
 * screen sets one today), then the name, A to Z; before this the squad's
 * stored order showed through, which is the order of its document ids, so
 * the names came out shuffled.
 *
 * Not for the scorecard: it keeps the innings' batting order and the order
 * bowlers came on, as rankings (top performers, player of the match) keep
 * theirs.
 *
 * The comparison is the same on the server and in the browser (a fixed
 * locale), so a server-rendered list hydrates unchanged: case and accents
 * ignored, numbers in names by value ("Player 2" before "Player 10").
 */

const collator = new Intl.Collator("en", {
  sensitivity: "base",
  numeric: true,
});

/** Two names, A to Z; a missing name last. */
export function compareNames(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  const x = (a ?? "").trim();
  const y = (b ?? "").trim();
  if (!x || !y) return x ? -1 : y ? 1 : 0;
  return collator.compare(x, y);
}

/** `items` A to Z by `nameOf` (equal names keep their order). */
export function byName<T>(
  items: readonly T[],
  nameOf: (item: T) => string | null | undefined,
): T[] {
  return [...items].sort((a, b) => compareNames(nameOf(a), nameOf(b)));
}

/** What a squad row needs to be ordered. */
export interface SquadOrderRow {
  user_id: string;
  batting_order?: number | null;
  user?: { full_name?: string | null } | null;
}

/**
 * Squad order: a set batting order first (lowest first), then the name,
 * then the player id, so two of the same name never swap between renders.
 */
export function compareSquadRows(a: SquadOrderRow, b: SquadOrderRow): number {
  return (
    compareBattingOrder(a.batting_order, b.batting_order) ||
    compareNames(a.user?.full_name, b.user?.full_name) ||
    compareIds(a.user_id, b.user_id)
  );
}

/** A set batting order first, lowest first; unset last. */
function compareBattingOrder(
  a: number | null | undefined,
  b: number | null | undefined,
): number {
  const x = a ?? null;
  const y = b ?? null;
  if (x === y) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  return x - y;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** `rows` in squad order (see {@link compareSquadRows}). */
export function inSquadOrder<T extends SquadOrderRow>(rows: readonly T[]): T[] {
  return [...rows].sort(compareSquadRows);
}
