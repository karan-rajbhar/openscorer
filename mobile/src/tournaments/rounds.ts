import type { CupMatch, TournamentPage } from "../data/tournament";
import { isBracketFormat } from "~/app/tournaments/rules";
import { firstFixtureDay, todayLocalDateInput, toLocalDateTimeInput } from "~/lib/local-datetime";
import { generateRoundRobinFixtures, planNextRound, type BracketMatch, type NextRound } from "~/lib/tournament-scheduler";
import { nrrFigures } from "~/lib/tournament-standings";

/** What comes next in a tournament, told from its matches. No phone code: tested in `src/lib/app-tournaments`. */

/** The matches of the groups and of the knockout, as the site's planner takes them. */
export const bracketMatches = (matches: CupMatch[]): BracketMatch[] =>
  matches.flatMap((m) =>
    m.stage === "group" || m.stage === "knockout"
      ? [{
          id: m.id, stage: m.stage, round: m.round ?? null, group: m.group_name ?? null, team1Id: m.team1_id, team2Id: m.team2_id,
          status: m.status, winnerId: m.winning_team_id ?? null, resultType: m.result_type ?? null, totals: nrrFigures(m, m.innings ?? []),
        }]
      : [],
  );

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

/** Null in a league: it has no rounds. */
export function nextRoundOf({ tournament, entries, matches }: TournamentPage): NextRound | null {
  if (!isBracketFormat(tournament.tournament_format)) return null;
  const seeds = entries.filter((e) => e.status === "confirmed").map((e) => e.team_id);
  return planNextRound({ format: tournament.tournament_format, seeds, matches: bracketMatches(matches) });
}

const pair = (a: string, b: string) => [a, b].sort().join("|");

/** Every pair of teams without a match yet, as the server will make them: how many, over how many rounds. */
export function fixturesToMake(teamIds: string[], matches: Pick<CupMatch, "team1_id" | "team2_id">[]): { matches: number; rounds: number } {
  const taken = new Set(matches.map((m) => pair(m.team1_id, m.team2_id)));
  const left = generateRoundRobinFixtures(teamIds).filter((f) => !taken.has(pair(f.homeTeamId, f.awayTeamId)));
  return { matches: left.length, rounds: Math.max(0, ...left.map((f) => f.round)) };
}

const addDays = (day: string, days: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return todayLocalDateInput(new Date(y!, m! - 1, d! + days));
};

/** The day of the last round, the first being on `first`. */
export const lastDay = (first: string, rounds: number, every: "day" | "week") => addDays(first, Math.max(0, rounds - 1) * (every === "week" ? 7 : 1));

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
