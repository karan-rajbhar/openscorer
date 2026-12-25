import type { Entry, TournamentPage, TournamentRow } from "../data/tournament";
import { tournamentFormatLabel } from "~/app/matches/create/match-setup";
import { endedByDate, FORMAT_NOTES, isBracketFormat, isTournamentOver, meetingsOf, tournamentStage } from "~/app/tournaments/rules";
import type { TournamentViewer } from "~/app/tournaments/viewer";
import { dateRange, shortDate } from "~/lib/dates";
import { todayLocalDateInput } from "~/lib/local-datetime";
import { finalByHand, type NextRound } from "~/lib/tournament-scheduler";
import { fixturesToMake, nextRoundOf, stageOf } from "./rounds";

/** What a tournament's page shows, to whom. No phone code: tested in `src/lib/app-tournaments`. */

export type TournamentTab = "overview" | "matches" | "table" | "stats" | "teams";

/** The site's names for them, as in the links people send. */
const SITE_TABS: readonly (readonly [site: string, tab: TournamentTab])[] = [["fixtures", "matches"], ["standings", "table"], ["analysis", "stats"], ["teams", "teams"]];

/** The tab a link asks for; any other text is the overview. */
export const tabFrom = (asked?: string | string[]): TournamentTab => SITE_TABS.find(([site]) => site === asked)?.[1] ?? "overview";

/** A tab in a link to the site; the overview has none. */
export const siteTab = (tab: TournamentTab): string => SITE_TABS.find(([, own]) => own === tab)?.[0] ?? "";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const teamsIn = (entries: Entry[]) => entries.filter((e) => e.status === "confirmed");
export const waitingIn = (entries: Entry[]) => entries.filter((e) => e.status === "pending");

/** "11 players · Asha Rao (c)". */
export function squadOf({ team }: Entry): string {
  const n = team?.team_players?.[0]?.count ?? 0;
  return [n ? count(n, "player") : "No players yet", team?.captain?.full_name && `${team.captain.full_name} (c)`].filter(Boolean).join(" · ");
}

/** The places a visitor asked for with teams of theirs, not given or not yet. */
export function askedBy({ organiser, teams }: Pick<TournamentViewer, "organiser" | "teams">, entries: Entry[]): Entry[] {
  const own = new Set(teams.map((t) => t.id));
  return organiser ? [] : entries.filter((e) => own.has(e.team_id) && (e.status === "pending" || e.status === "rejected"));
}

/** The page once a team is put in, asked for or taken out: shown at once, and read again later. */
export function withEntry(d: TournamentPage, team: TournamentViewer["teams"][number], { id, status }: Pick<Entry, "id" | "status">): TournamentPage {
  const { name, short_name, players } = team;
  const added = { id, team_id: team.id, registered_at: new Date().toISOString(), team: { id: team.id, name, short_name, logo_url: null, team_players: [{ count: players }] } };
  const before = d.entries.find((e) => e.id === id);
  return { ...d, entries: [...d.entries.filter((e) => e !== before), { ...(before ?? added), status }] };
}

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
  ];
}

/** Only when it says more than the dates do. */
export function statusOf({ tournament: t, matches }: Pick<TournamentPage, "tournament" | "matches">, now = new Date()): { label: string; tone: "live" | "neutral" } | null {
  if (matches.some((m) => m.status === "live")) return { label: "Live", tone: "live" };
  if (t.status === "cancelled") return { label: "Cancelled", tone: "neutral" };
  if (tournamentStage(t, todayLocalDateInput(now)) === "ended") return { label: `Ended ${shortDate(t.end_date)}`.trim(), tone: "neutral" };
  if (t.status !== "completed") return null;
  // Closed before its last day: it did not end on that day.
  return { label: t.end_date && endedByDate({ end_date: t.end_date }, now) ? `Ended ${shortDate(t.end_date)}` : "Finished", tone: "neutral" };
}

export const FORMATS = [
  { value: "league", label: "League", note: FORMAT_NOTES.league },
  { value: "knockout", label: "Knockout", note: FORMAT_NOTES.knockout },
  { value: "mixed", label: "Groups", note: FORMAT_NOTES.mixed },
  { value: "round_robin", label: "Twice each", note: FORMAT_NOTES.round_robin },
] as const;

/** "15 Jul to 30 Aug 2026 · Mill Lane". */
export const placeOf = (t: Pick<TournamentRow, "start_date" | "end_date" | "venue">): string =>
  [t.start_date && t.start_date === t.end_date ? shortDate(t.start_date) : dateRange(t.start_date, t.end_date), t.venue].filter(Boolean).join(" · ");

/** The same with how it is played: "15 Jul to 30 Aug 2026 · Mill Lane · League · 8 overs". A line never ends within "8 overs". */
export const factsOf = (t: TournamentPage["tournament"]): string =>
  [placeOf(t), FORMATS.find((f) => f.value === (t.tournament_format ?? "league"))?.label, tournamentFormatLabel(t)?.replace(/ /g, "\u00a0")].filter(Boolean).join(" · ");

export interface Todo {
  key: "requests" | "teams" | "fixtures" | "round" | "close";
  title: string;
  note: string;
}

/** Whether a cup has its first step behind it. All of a first round can be made by hand, and then only the plan tells. */
const hasBegun = (matches: TournamentPage["matches"], round: NextRound | null) =>
  matches.some((m) => m.stage) || !(round?.kind === "groups" || round?.kind === "invalid" || (round?.kind === "knockout" && round.round === 1));

/** The matches to make now: all of a league's, what comes after them, or a round of a knockout. */
function matchesToMake({ tournament: t, entries, matches }: TournamentPage, round: NextRound | null): Todo | null {
  const teams = teamsIn(entries);
  if (!isBracketFormat(t.tournament_format) && !matches.length) {
    const { matches: n } = fixturesToMake(teams.map((e) => e.team_id), [], t);
    return { key: "fixtures", title: "Make the matches", note: `${count(n, "match", "matches")}: everyone against everyone${meetingsOf(t.tournament_format) > 1 ? ", twice" : ""}` };
  }
  if (round?.kind === "knockout" && round.left !== undefined) {
    // Of two teams nobody can tell which match is the last.
    if (round.left > 0 || teams.length < 3) return null;
    const last = finalByHand(t, matches)?.match;
    return { key: "round", title: "The league is over", note: last ? `Was ${last.team1.name} v ${last.team2.name} the final?` : "Make a final, or let the table decide" };
  }
  if (round?.kind === "groups") return { key: "round", title: "Make the groups", note: `${teams.length} teams are in` };
  if (round?.kind === "undecided") {
    const asked = matches.filter((m) => round.matchIds.includes(m.id));
    if (asked.length > 1) return { key: "round", title: `${asked.length} matches have no winner`, note: "Say who goes through" };
    return { key: "round", title: round.label === "Final" ? "Who gets the cup?" : "Who goes through?", note: asked.map((m) => `${m.team1.name} or ${m.team2.name}`).join() };
  }
  if (round?.kind !== "knockout") return null;
  const n = round.fixtures.length;
  if (round.again) return { key: "round", title: `Make ${n === 1 ? "a match" : `${n} matches`} again`, note: round.again };
  return hasBegun(matches, round)
    ? { key: "round", title: "Make the next round", note: `${round.label}: everything before it is played` }
    : { key: "round", title: "Make the first round", note: `${teams.length} teams are in` };
}

/** What is to be made next in a cup, or after a league. */
export function roundTitle(d: TournamentPage): string {
  const round = nextRoundOf(d);
  if (round?.kind === "complete" || (round?.kind === "undecided" && round.label === "Final")) return "The final";
  if (!isBracketFormat(d.tournament.tournament_format) && !d.matches.some((m) => m.stage === "knockout")) return round?.kind === "knockout" && round.left === 0 ? "The league is over" : "Final or semi-finals";
  return hasBegun(d.matches, round) ? "Next round" : d.tournament.tournament_format === "mixed" ? "Make the groups" : "Make the first round";
}

/** Who won the knockout, or got the cup after a final that nobody won: two can share it. The site's planner does not follow a first round drawn by hand, nor one with a team that was taken out since: then the final says it. */
function championsOf(d: TournamentPage): string[] {
  const round = nextRoundOf(d);
  if (round?.kind === "complete") return round.championIds;
  const final = d.matches.find((m) => stageOf(m) === "Final");
  if (final?.winning_team_id) return [final.winning_team_id];
  // Where the planner follows, it knows better: a final whose cup was given may be played after all.
  return (round?.kind === "invalid" && final?.through?.team_ids) || [];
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
  const short = teams.length < 2 ? "Two are needed for a match" : isBracketFormat(t.tournament_format) && round?.kind === "invalid" && !matches.some((m) => m.stage) ? round.reason : null;
  const decided = championsOf(d).length > 0;
  const todos: (Todo | false | null)[] = [
    asking.length > 0 && {
      key: "requests",
      title: asking.length === 1 ? "A team wants to play" : `${asking.length} teams want to play`,
      note: asking.map((e) => e.team?.name ?? "Team").join(", "),
    },
    !ended && short !== null && { key: "teams", title: teams.length ? "Add more teams" : "Add the teams", note: short },
    short === null && (!ended || matches.length > 0) && matchesToMake(d, round),
    (ended || decided) && { key: "close", title: "Close the tournament", note: decided ? "The final is over" : `Its last day was ${shortDate(t.end_date)}` },
  ];
  return todos.filter((x) => !!x);
}

/** Who won it, once that is certain; in a closed league without a final, who finished first. */
export function winnerOf(d: TournamentPage): { teamIds: string[]; words: string } | null {
  const teamIds = championsOf(d);
  if (teamIds.length) return { teamIds, words: teamIds.length > 1 ? "Joint winners" : "Winners" };
  const { status, tournament_format } = d.tournament;
  const first = d.table[0];
  const byTable = !isBracketFormat(tournament_format) && !d.matches.some((m) => m.stage === "knockout");
  return status === "completed" && byTable && first && first.matches_played > 0 ? { teamIds: [first.team_id], words: "Finished first" } : null;
}
