import type { CupMatch, TournamentPage } from "../data/tournament";
import { isBracketFormat, meetingsOf } from "~/app/tournaments/rules";
import { firstFixtureDay, todayLocalDateInput, toLocalDateTimeInput } from "~/lib/local-datetime";
import { bracketMatches, missingFixtures, planNextRound, tableMatches, type LeagueOf, type NextRound } from "~/lib/tournament-scheduler";

/** What comes next in a tournament, told from its matches. No phone code: tested in `src/lib/app-tournaments`. */

/** "Group stage", "Semi-final", "Final", as the server put it in the title. Null for a match outside the rounds. */
export function stageOf({ stage, round, title }: Pick<CupMatch, "stage" | "round" | "title">): string | null {
  if (stage === "group") return "Group stage";
  if (stage !== "knockout") return null;
  return /^(.+?)(?: \d+)?: /.exec(title ?? "")?.[1] ?? `Round ${round ?? 1}`;
}

/** Matches under the round each belongs to, rounds and matches in the order given. A league has one part, without a name. */
export function byStage(matches: CupMatch[]): { stage: string | null; matches: CupMatch[] }[] {
  const stages = new Map<string | null, CupMatch[]>();
  for (const m of matches) stages.set(stageOf(m), [...(stages.get(stageOf(m)) ?? []), m]);
  return [...stages].map(([stage, listed]) => ({ stage, matches: listed }));
}

/** What comes after a league too: its final, or a round before that. Null until it has a match. */
export function nextRoundOf({ tournament, entries, matches, table }: TournamentPage): NextRound | null {
  if (!isBracketFormat(tournament.tournament_format) && !matches.length) return null;
  const seeds = entries.filter((e) => e.status === "confirmed").map((e) => e.team_id);
  return planNextRound({ format: tournament.tournament_format, seeds, matches: bracketMatches(matches, tournament), table, knockoutSeeds: tournament.knockout_seeds, knockoutMadeAt: tournament.knockout_made_at });
}

/** The league's matches that nobody has made yet, both of a pair where everyone meets everyone twice. */
const toMakeOf = (teamIds: string[], matches: Pick<CupMatch, "team1_id" | "team2_id">[], league: LeagueOf) => missingFixtures(teamIds, tableMatches(league, matches), meetingsOf(league.tournament_format));

/** As the server will make them: how many, over how many rounds. */
export function fixturesToMake(teamIds: string[], matches: Pick<CupMatch, "team1_id" | "team2_id">[], league: LeagueOf = {}): { matches: number; rounds: number } {
  const left = toMakeOf(teamIds, matches, league);
  return { matches: left.length, rounds: left.at(-1)?.turn ?? 0 };
}

/** Who still has to meet, once some matches are made: "No match yet: Mill Owls v Harbour Kites". Where all meet twice these two may have met. */
export function stillToMeet(teams: { team_id: string; team: { name: string } | null }[], matches: Pick<CupMatch, "team1_id" | "team2_id">[], league: LeagueOf = {}): string | null {
  const left = toMakeOf(teams.map((t) => t.team_id), matches, league);
  if (!matches.length || !left.length) return null;
  const name = (id: string) => teams.find((t) => t.team_id === id)?.team?.name ?? "A team";
  const [words, many] = meetingsOf(league.tournament_format) > 1 ? ["Still to make", "matches"] : ["No match yet", "pairs of teams"];
  return `${words}: ${left.length > 3 ? `${left.length} ${many}` : left.map((f) => `${name(f.homeTeamId)} v ${name(f.awayTeamId)}`).join(", ")}`;
}

const addDays = (day: string, days: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return todayLocalDateInput(new Date(y!, m! - 1, d! + days));
};

/** When new matches may begin: the day after the last one there is, else the first day of the tournament. */
export function firstDay({ tournament, matches }: Pick<TournamentPage, "tournament" | "matches">, now = new Date()): { day: string; time: string } {
  const last = matches.map((m) => m.scheduled_at ?? "").sort().at(-1);
  if (last) {
    const [day = "", time = "10:00"] = toLocalDateTimeInput(last).split("T");
    const next = addDays(day, 1);
    // The round before may have ended a while ago.
    return { day: firstFixtureDay(next, time, now), time };
  }
  return { day: firstFixtureDay(tournament.start_date?.slice(0, 10), "10:00", now), time: "10:00" };
}
