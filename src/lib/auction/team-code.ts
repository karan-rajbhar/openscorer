import type { AuctionTeam } from "~/lib/auction/types";
import { deriveShortName } from "~/lib/utils";

/**
 * A team in a chip: its own short name when that is short, else a code
 * made from its name. Never the whole name, which no chip can hold.
 */
export function teamCode(team: Pick<AuctionTeam, "name" | "short_name">) {
  const short = team.short_name?.trim();
  if (short && short.length <= 10) return short;
  return deriveShortName(short || team.name) || "Team";
}

/** A team's code, or its whole name when another team has the same code. */
export function teamCodeAmong(
  team: AuctionTeam,
  teams: readonly AuctionTeam[],
): string {
  const code = teamCode(team);
  return teams.some((t) => t.id !== team.id && teamCode(t) === code)
    ? team.name
    : code;
}
