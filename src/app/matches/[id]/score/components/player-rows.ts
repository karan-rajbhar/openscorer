import type {
  BattingPerformance,
  BowlingPerformance,
  TeamPlayer,
} from "~/lib/match-types";
import { byName, compareNames } from "~/lib/player-order";

/** One selectable row in the scoring screen's player picker. */
export interface PickerRow {
  id: string;
  name: string;
  /** Finds them by "@name", and tells two of one name apart. */
  username?: string | null;
  /** "(c)", "(wk)", "(vc)" */
  role?: string | null;
  /** Today's figures, e.g. "23 (17)" or "2-0-14-1". */
  detail?: string | null;
  /** Neutral marker such as "Striker", "Bowling". */
  tag?: string | null;
  /** Why the row cannot be picked; the row is disabled when set. */
  disabledReason?: string | null;
  /** Soft warning that does not block the pick, e.g. "Retired hurt". */
  note?: string | null;
  /**
   * Chosen for something in the dialog (an end: "Striker", "Non-striker"):
   * the row is highlighted and carries a pill with a tick, in place, so a
   * choice made earlier in the dialog never seems to vanish. `strong`
   * fills the pill.
   */
  mark?: { label: string; strong?: boolean } | null;
  /**
   * An answer that is nobody ("Not sure who"): in the list, and never found
   * by a typed name.
   */
  nobody?: boolean;
}

export function roleLabel(role?: string | null): string | null {
  switch (role) {
    case "captain":
      return "(c)";
    case "vice_captain":
      return "(vc)";
    case "wicket_keeper":
      return "(wk)";
    default:
      return null;
  }
}

type PickablePlayer = Pick<TeamPlayer, "user_id"> &
  Partial<Pick<TeamPlayer, "batting_order" | "role_in_team">> & {
    user?: { full_name?: string | null; username?: string | null } | null;
  };

/** Dedupe by user id, drop blanks and excluded ids, keep roster order. */
function rosterOf<T extends PickablePlayer>(
  players: T[],
  exclude: Array<Set<string> | string | null | undefined> = [],
): T[] {
  const isExcluded = (id: string) =>
    exclude.some((e) => (typeof e === "string" ? e === id : e?.has(id)));
  const seen = new Map<string, T>();
  for (const p of players) {
    if (!p?.user_id || seen.has(p.user_id) || isExcluded(p.user_id)) continue;
    seen.set(p.user_id, p);
  }
  return Array.from(seen.values());
}

const nameOf = (p: PickablePlayer) => p.user?.full_name || "Unknown";

/** Picker rows A to Z (`~/lib/player-order`). */
const byRowName = (rows: PickerRow[]) => byName(rows, (r) => r.name);

/**
 * Who may play for this side today (`sideRuleOf` in `~/lib/match-players`):
 * a reason means they played for the other side, and their row is shown
 * disabled with it rather than left out. `alsoIn` names the other squad
 * of someone in both, so the scorer knows why they are offered twice.
 */
export interface SideRules {
  unavailable?: (playerId: string) => string | null;
  alsoIn?: ReadonlyMap<string, string>;
}

/** The side's reason against a player, or a note that they are in both squads. */
function applySide(row: PickerRow, side: SideRules = {}): boolean {
  const reason = side.unavailable?.(row.id) ?? null;
  if (reason) {
    row.disabledReason = reason;
    return true;
  }
  const other = side.alsoIn?.get(row.id);
  if (other && !row.note) {
    row.note = `Also in ${other}${other.endsWith("s") ? "'" : "'s"} squad`;
  }
  return false;
}

/**
 * Batting candidates, ordered: yet to bat (a set batting order first, then
 * A to Z; nobody preselected), retired hurt (may resume), the pair at the
 * crease (picking one swaps the slots), then dismissed batters (disabled, in
 * the order they batted), then those who played for the other side.
 */
export function buildBatterRows({
  players,
  performances = [],
  dismissedIds,
  excludeIds,
  bowlerId,
  strikerId,
  nonStrikerId,
  side,
}: {
  players: PickablePlayer[];
  performances?: BattingPerformance[];
  dismissedIds?: Set<string>;
  excludeIds?: Set<string>;
  bowlerId?: string | null;
  strikerId?: string | null;
  nonStrikerId?: string | null;
  side?: SideRules;
}): { rows: PickerRow[] } {
  const perfs = new Map(performances.map((p) => [p.user_id, p]));
  const roster = rosterOf(players, [excludeIds, bowlerId]);

  const yetToBat: Array<{ row: PickerRow; order: number }> = [];
  const retired: PickerRow[] = [];
  const crease: PickerRow[] = [];
  const out: Array<{ row: PickerRow; position: number }> = [];
  const otherSide: PickerRow[] = [];

  roster.forEach((p) => {
    const perf = perfs.get(p.user_id);
    const row: PickerRow = {
      id: p.user_id,
      name: nameOf(p),
      username: p.user?.username,
      role: roleLabel(p.role_in_team),
      detail: perf
        ? `${perf.runs_scored ?? 0} (${perf.balls_faced ?? 0})`
        : null,
    };
    const isOut = perf?.is_out || dismissedIds?.has(p.user_id);
    if (!perf && applySide(row, side)) {
      otherSide.push(row);
    } else if (p.user_id === strikerId || p.user_id === nonStrikerId) {
      row.tag = p.user_id === strikerId ? "Striker" : "Non-striker";
      crease.push(row);
    } else if (isOut) {
      row.disabledReason =
        perf?.dismissal_type === "retired_out" ? "Retired out" : "Out";
      out.push({ row, position: perf?.batting_position ?? 99 });
    } else if (perf?.dismissal_type === "retired_hurt") {
      row.note = "Retired hurt";
      retired.push(row);
    } else {
      yetToBat.push({ row, order: p.batting_order ?? 99 });
    }
  });

  yetToBat.sort(
    (a, b) => a.order - b.order || compareNames(a.row.name, b.row.name),
  );
  out.sort((a, b) => a.position - b.position);

  return {
    rows: [
      ...yetToBat.map((y) => y.row),
      ...byRowName(retired),
      ...crease,
      ...out.map((o) => o.row),
      ...byRowName(otherSide),
    ],
  };
}

/** Standard limited-overs cap: a fifth of the innings, rounded up. */
export function bowlerQuota(oversPerInnings?: number | null): number | null {
  if (!oversPerInnings || oversPerInnings < 5) return null;
  return Math.ceil(oversPerInnings / 5);
}

/**
 * Bowling candidates, ordered: bowlers already in the attack, then the rest
 * of the side, then those past the usual quota (still allowed: the engine
 * does not enforce it), then who bowled in the previous over and anyone of
 * the other side (disabled). A to Z inside each group, so a bowler keeps
 * their place from over to over (by overs bowled, they moved as the innings
 * went on, under a scorer's thumb).
 */
export function buildBowlerRows({
  players,
  performances = [],
  excludeIds,
  batterIds = [],
  currentBowlerId,
  lastOverBowlerIds,
  oversPerInnings,
  side,
}: {
  players: PickablePlayer[];
  performances?: BowlingPerformance[];
  excludeIds?: Set<string>;
  batterIds?: Array<string | null | undefined>;
  currentBowlerId?: string | null;
  /** Two when one could not finish the over. */
  lastOverBowlerIds?: readonly string[];
  oversPerInnings?: number | null;
  side?: SideRules;
}): { rows: PickerRow[]; onlyEligibleId: string | null } {
  const perfs = new Map(performances.map((p) => [p.user_id, p]));
  const quota = bowlerQuota(oversPerInnings);
  const roster = rosterOf(players, [excludeIds, ...batterIds]);

  const used: PickerRow[] = [];
  const fresh: PickerRow[] = [];
  const capped: PickerRow[] = [];
  const blocked: PickerRow[] = [];

  for (const p of roster) {
    const perf = perfs.get(p.user_id);
    const completed = Math.floor(perf?.overs_bowled ?? 0);
    const left = quota !== null ? Math.max(quota - completed, 0) : null;
    const figures = perf
      ? `${perf.overs_bowled ?? 0}-${perf.maidens ?? 0}-${perf.runs_conceded ?? 0}-${perf.wickets_taken ?? 0}`
      : null;
    const row: PickerRow = {
      id: p.user_id,
      name: nameOf(p),
      username: p.user?.username,
      role: roleLabel(p.role_in_team),
      detail:
        figures && left !== null && left > 0
          ? `${figures} · ${left} left`
          : figures,
      tag: p.user_id === currentBowlerId ? "Bowling" : null,
    };
    if (!perf && applySide(row, side)) {
      blocked.push(row);
    } else if (lastOverBowlerIds?.includes(p.user_id)) {
      row.disabledReason = "Bowled last over";
      blocked.push(row);
    } else if (left === 0) {
      row.note = "Quota used";
      capped.push(row);
    } else if (perf) {
      used.push(row);
    } else {
      fresh.push(row);
    }
  }

  const eligible = [
    ...byRowName(used),
    ...byRowName(fresh),
    ...byRowName(capped),
  ];
  return {
    rows: [...eligible, ...byRowName(blocked)],
    onlyEligibleId: eligible.length === 1 ? (eligible[0]?.id ?? null) : null,
  };
}

/**
 * Fielders A to Z, the other side's last. Nobody is moved up for their
 * squad role: "(wk)" is a standing role, and today's keeper may be someone
 * else (other scoring apps name the keeper in each match's line-up), so a
 * marked keeper on top for a stumping invited recording the wrong one. The
 * role still shows beside the name.
 */
export function buildFielderRows({
  players,
  bowlerId,
  side,
}: {
  players: PickablePlayer[];
  bowlerId?: string | null;
  side?: SideRules;
}): PickerRow[] {
  const all = rosterOf(players).map<PickerRow>((p) => ({
    id: p.user_id,
    name: nameOf(p),
    username: p.user?.username,
    role: roleLabel(p.role_in_team),
    tag: p.user_id === bowlerId ? "Bowler" : null,
  }));
  const otherSide = all.filter((r) => r.id !== bowlerId && applySide(r, side));
  const rows = byRowName(all.filter((r) => !otherSide.includes(r)));
  return [...rows, ...byRowName(otherSide)];
}
