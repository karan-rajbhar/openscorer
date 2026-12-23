import { roleLabel, type PickerRow, type SideRules } from "~/app/matches/[id]/score/components/player-rows";
import type { TeamPlayer } from "~/lib/match-types";
import { inSquadOrder } from "~/lib/player-order";

/** A side's squad while it plays, apart from how it is shown. No phone code: tested with the site. */

export interface SquadRow extends PickerRow {
  /** Whoever has played stays: the scorecard has them. */
  removable: boolean;
}

interface Side {
  players: TeamPlayer[];
  batting: boolean;
  /** At the crease or bowling now. */
  active: ReadonlySet<string>;
  /** Have played for this side. */
  used?: ReadonlySet<string>;
  out: ReadonlySet<string>;
  rules?: SideRules;
}

export function squadRows({ players, batting, active, used, out, rules }: Side): SquadRow[] {
  return inSquadOrder(players).map((p) => {
    const id = p.user_id;
    const removable = !active.has(id) && !used?.has(id);
    return {
      id,
      name: p.user?.full_name || "Player",
      username: p.user?.username,
      role: roleLabel(p.role_in_team),
      tag: active.has(id) ? (batting ? "Batting" : "Bowling") : batting && out.has(id) ? "Out" : removable ? null : "Has played",
      note: rules?.unavailable?.(id) ?? null,
      removable,
    };
  });
}

export const SQUAD_ROLES = [
  ["captain", "Captain"],
  ["vice_captain", "Vice-captain"],
  ["wicket_keeper", "Wicket-keeper"],
] as const;
export type SquadRole = (typeof SQUAD_ROLES)[number][0];

/** What giving somebody this role does to who has it: a team has one captain and may have two keepers, a player has one role. */
export function roleTakes(role: SquadRole, playerId: string, players: readonly TeamPlayer[]): string | null {
  const has = players.find((p) => p.user_id === playerId)?.role_in_team;
  if (has === role) return null;
  const other = players.find((p) => p.role_in_team === role)?.user?.full_name;
  const own = SQUAD_ROLES.find(([r]) => r === has)?.[1].toLowerCase();
  if (other) return `${role === "wicket_keeper" ? "As well as" : "Instead of"} ${other}${own ? `, no longer ${own}` : ""}`;
  return own ? `No longer ${own} then` : null;
}

/** How many there are, and how many are missing from a full side. */
export const squadCount = (n: number): string =>
  n === 0 ? "Nobody yet" : `${n} ${n === 1 ? "player" : "players"}${n < 11 ? `, ${11 - n} short of eleven` : ""}`;
