import type { FixInnings } from "../components/FixMistakeDialog";
import type { ScoringSide } from "../scoring-views";
import { inningsName } from "./innings-name";
import type { LoadedScreen } from "./use-scoring-screen";

/**
 * Both sides with their squads, and the match's innings in order (named
 * "1st innings · Omkar 11"): for Fix a mistake and the Scorecard and Balls
 * views.
 */
export function matchSidesOf(
  s: Pick<LoadedScreen, "match" | "battingTeam" | "bowlingTeam" | "battingTeamPlayers" | "bowlingTeamPlayers">,
): {
  sides: ScoringSide[];
  innings: FixInnings[];
} {
  const { battingTeam, bowlingTeam, battingTeamPlayers, bowlingTeamPlayers, match } = s;
  const sides = [
    battingTeam && {
      id: battingTeam.id,
      name: battingTeam.name,
      players: battingTeamPlayers,
    },
    bowlingTeam && {
      id: bowlingTeam.id,
      name: bowlingTeam.name,
      players: bowlingTeamPlayers,
    },
  ].filter((t): t is NonNullable<typeof t> => Boolean(t));
  const teamName = (id: string | null | undefined) =>
    sides.find((t) => t.id === id)?.name ?? "";
  const innings = [...(match.innings ?? [])]
    .sort((a, b) => a.innings_number - b.innings_number)
    .map((i) => ({
      id: i.id,
      number: i.innings_number,
      teamId: i.team_id,
      label: `${inningsName(match, i)} · ${teamName(i.team_id)}`,
    }));
  return { sides, innings };
}
