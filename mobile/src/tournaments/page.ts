import type { Entry, TournamentPage } from "../data/tournament";
import { tournamentFormatLabel } from "~/app/matches/create/match-setup";
import { endedByDate, isBracketFormat, isTournamentOver } from "~/app/tournaments/rules";
import { dateRange, shortDate } from "~/lib/dates";
import type { NextRound } from "~/lib/tournament-scheduler";
import { fixturesToMake, nextRoundOf } from "./rounds";

/** What a tournament's page shows, to whom. No phone code: tested in `src/lib/app-tournaments`. */

export type TournamentTab = "overview" | "matches" | "table" | "stats" | "teams" | "auction";

/** The site's names for them, as in the links people send. */
const SITE_TABS: readonly (readonly [site: string, tab: TournamentTab])[] = [["fixtures", "matches"], ["standings", "table"], ["analysis", "stats"], ["teams", "teams"], ["auction", "auction"]];

/** The tab a link asks for; any other text is the overview. */
export const tabFrom = (asked?: string | string[]): TournamentTab => SITE_TABS.find(([site]) => site === asked)?.[1] ?? "overview";

/** A tab in a link to the site; the overview has none. */
export const siteTab = (tab: TournamentTab): string => SITE_TABS.find(([, own]) => own === tab)?.[0] ?? "";

export const teamsIn = (entries: Entry[]) => entries.filter((e) => e.status === "confirmed");
export const waitingIn = (entries: Entry[]) => entries.filter((e) => e.status === "pending");

const someonePlayed = (d: TournamentPage) => d.table.some((r) => r.matches_played > 0);

/** A tab with nothing in it is only there for the organiser who can fill it. */
export function tabsOf(d: TournamentPage, organiser: boolean): { value: TournamentTab; label: string }[] {
  const { tournament: t, table, entries, matches } = d;
  const open = !isTournamentOver(t.status);
  const tab = (value: TournamentTab, label: string, there: boolean) => (there ? [{ value, label }] : []);
  return [
    ...tab("overview", "Overview", true),
    ...tab("matches", "Matches", matches.length > 0 || (organiser && open)),
    // A knockout is not decided on points: its table waits for figures to show.
    ...tab("table", "Table", table.length > 0 && (t.tournament_format !== "knockout" || someonePlayed(d))),
    ...tab("stats", "Stats", matches.some((m) => m.status === "completed")),
    ...tab("teams", "Teams", open || teamsIn(entries).length > 0),
    ...tab("auction", "Auction", organiser ? open || Boolean(t.auction_status) : Boolean(t.auction_status) && t.auction_status !== "setup"),
  ];
}

/** Only when it says more than the dates do. */
export function statusOf({ tournament: t, matches }: Pick<TournamentPage, "tournament" | "matches">, now = new Date()): { label: string; tone: "live" | "neutral" } | null {
  if (matches.some((m) => m.status === "live")) return { label: "Live", tone: "live" };
  if (t.status === "cancelled") return { label: "Cancelled", tone: "neutral" };
  if (endedByDate(t, now)) return { label: `Ended ${shortDate(t.end_date)}`, tone: "neutral" };
  if (t.status !== "completed") return null;
  // Closed before its last day: it did not end on that day.
  return { label: t.end_date && endedByDate({ end_date: t.end_date }, now) ? `Ended ${shortDate(t.end_date)}` : "Finished", tone: "neutral" };
}

export const FORMATS = [
  { value: "league", label: "League", note: "Everyone plays everyone once. The table decides." },
  { value: "knockout", label: "Knockout", note: "The loser is out. You make each round from the winners." },
  { value: "mixed", label: "Groups", note: "Small leagues first, then the best of each group play a knockout." },
  { value: "round_robin", label: "Twice each", note: "A league where everyone meets everyone twice." },
] as const;

/** "15 Jul to 30 Aug 2026 · Mill Lane · League · 8 overs". */
export function factsOf(t: TournamentPage["tournament"]): string {
  const dates = t.start_date && t.start_date === t.end_date ? shortDate(t.start_date) : dateRange(t.start_date, t.end_date);
  const format = FORMATS.find((f) => f.value === (t.tournament_format ?? "league"))?.label;
  return [dates, t.venue, format, tournamentFormatLabel(t)].filter(Boolean).join(" · ");
}

export interface Todo {
  key: "requests" | "teams" | "fixtures" | "round" | "close";
  title: string;
  note: string;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The matches to make now: all of a league's, or a round of a knockout. */
function matchesToMake({ tournament: t, entries, matches }: TournamentPage, round: NextRound | null): Todo | null {
  const teams = teamsIn(entries);
  if (!isBracketFormat(t.tournament_format)) {
    if (matches.length > 0) return null;
    const { matches: n } = fixturesToMake(teams.map((e) => e.team_id), []);
    return { key: "fixtures", title: "Make the matches", note: `${count(n, "match", "matches")}: everyone against everyone` };
  }
  if (round?.kind === "groups") return { key: "round", title: "Make the groups", note: `${teams.length} teams are in` };
  if (round?.kind === "undecided") return { key: "round", title: "A match has no winner", note: "Decide it before the next round" };
  if (round?.kind !== "knockout") return null;
  return matches.some((m) => m.stage)
    ? { key: "round", title: "Make the next round", note: `${round.label}: everything before it is played` }
    : { key: "round", title: "Make the first round", note: `${teams.length} teams are in` };
}

/** What waits for the organiser, the first to be done first. */
export function todosOf(d: TournamentPage, now = new Date()): Todo[] {
  const { tournament: t, entries, matches } = d;
  if (isTournamentOver(t.status)) return [];
  const teams = teamsIn(entries);
  const asking = waitingIn(entries);
  const round = nextRoundOf(d);
  const ended = endedByDate(t, now);
  // Groups need more teams than a single match does.
  const short = teams.length < 2 ? "Two are needed for a match" : round?.kind === "invalid" && !matches.some((m) => m.stage) ? round.reason : null;
  const decided = round?.kind === "complete";
  const todos: (Todo | false | null)[] = [
    asking.length > 0 && {
      key: "requests",
      title: asking.length === 1 ? "A team wants to play" : `${asking.length} teams want to play`,
      note: asking.map((e) => e.team?.name ?? "Team").join(", "),
    },
    !ended && short !== null && { key: "teams", title: teams.length ? "Add more teams" : "Add the teams", note: short },
    short === null && (!ended || matches.length > 0) && matchesToMake(d, round),
    (ended || decided) && { key: "close", title: "Close the tournament", note: decided ? "The final is played" : `Its last day was ${shortDate(t.end_date)}` },
  ];
  return todos.filter((x) => !!x);
}

/** Who won it, once that is certain; in a closed league, who finished first. */
export function winnerOf(d: TournamentPage): { teamId: string; words: string } | null {
  const round = nextRoundOf(d);
  if (round?.kind === "complete") return { teamId: round.championId, words: "Winners" };
  const first = d.table[0];
  return !round && d.tournament.status === "completed" && first && first.matches_played > 0 ? { teamId: first.team_id, words: "Finished first" } : null;
}
