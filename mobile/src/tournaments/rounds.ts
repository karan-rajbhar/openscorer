import type { CupMatch, TournamentPage } from "../data/tournament";
import { isBracketFormat, meetingsOf } from "~/app/tournaments/rules";
import type { MatchToPlan } from "~/lib/timetable";
import { leagueToPlan } from "~/lib/timetable-page";
import { bracketMatches, missingFixtures, planNextRound, tableMatches, type LeagueOf, type NextRound } from "~/lib/tournament-scheduler";

/** What comes next in a tournament, told from its matches. No phone code: tested in `src/lib/app-tournaments`. */

export { byStage, stageOf } from "~/lib/tournament-scheduler";

/** What comes after a league too: its final, or a round before that. Null until it has a match. */
export function nextRoundOf({ tournament, entries, matches, table }: TournamentPage): NextRound | null {
  if (!isBracketFormat(tournament.tournament_format) && !matches.length) return null;
  const seeds = entries.filter((e) => e.status === "confirmed").map((e) => e.team_id);
  return planNextRound({ format: tournament.tournament_format, seeds, matches: bracketMatches(matches, tournament), table, knockoutSeeds: tournament.knockout_seeds, knockoutMadeAt: tournament.knockout_made_at });
}

/** The league's matches that nobody has made yet, both of a pair where everyone meets everyone twice. */
const toMakeOf = (teamIds: string[], matches: Pick<CupMatch, "team1_id" | "team2_id">[], league: LeagueOf) => missingFixtures(teamIds, tableMatches(league, matches), meetingsOf(league.tournament_format));

/** As the server will make them: how many, over how many rounds, and each with its round. */
export function fixturesToMake(teamIds: string[], matches: Pick<CupMatch, "team1_id" | "team2_id">[], league: LeagueOf = {}): { matches: number; rounds: number; toPlan: MatchToPlan[] } {
  const left = toMakeOf(teamIds, matches, league);
  return { matches: left.length, rounds: left.at(-1)?.turn ?? 0, toPlan: leagueToPlan(left) };
}

/** Who still has to meet, once some matches are made: "No match yet: Mill Owls v Harbour Kites". Where all meet twice these two may have met. */
export function stillToMeet(teams: { team_id: string; team: { name: string } | null }[], matches: Pick<CupMatch, "team1_id" | "team2_id">[], league: LeagueOf = {}): string | null {
  const left = toMakeOf(teams.map((t) => t.team_id), matches, league);
  if (!matches.length || !left.length) return null;
  const name = (id: string) => teams.find((t) => t.team_id === id)?.team?.name ?? "A team";
  const [words, many] = meetingsOf(league.tournament_format) > 1 ? ["Still to make", "matches"] : ["No match yet", "pairs of teams"];
  return `${words}: ${left.length > 3 ? `${left.length} ${many}` : left.map((f) => `${name(f.homeTeamId)} v ${name(f.awayTeamId)}`).join(", ")}`;
}
