/** What a team's page shows and how it says it. No phone code: tested with the site. */
import { formatPlayerRole, roleMark } from "~/lib/cricket";
import { cardDate } from "~/lib/dates";
import { invitedTo } from "~/lib/invited";
import { listedAt } from "~/lib/match-groups";
import type { NamedTeam } from "~/lib/claims/types";
import type { Match } from "~/lib/match-types";
import { inSquadOrder, type SquadOrderRow } from "~/lib/player-order";
import { becomesGuest, type PlayerClaim } from "~/lib/squad-claims";
import { TEAM_COLOR_SWATCHES } from "~/lib/team-colors";
import { FINISHED_STATUSES } from "~/lib/team-record";
import type { TeamStats, TeamTotal } from "~/lib/team-stats";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// --- its tabs ----------------------------------------------------------------

/** By the names the site's links use ("?tab=squad"). */
export type TeamTab = "matches" | "squad" | "stats";

/** Without a finished match there is nothing to count. */
export const teamTabs = (finished: boolean): { value: TeamTab; label: string }[] => [
  { value: "matches", label: "Matches" },
  { value: "squad", label: "Squad" },
  ...(finished ? [{ value: "stats" as const, label: "Stats" }] : []),
];

/** What the link asked for, if it is there. `toFill`: a new team, whose people are what comes next. */
export const openTab = (asked: string | undefined, tabs: readonly { value: TeamTab }[], toFill: boolean): TeamTab =>
  tabs.find((t) => t.value === asked)?.value ?? (toFill ? "squad" : "matches");

// --- how it goes -------------------------------------------------------------

const RESULT = { W: "Won", L: "Lost", T: "Tied", D: "Drawn", NR: "No result" } as const;
export type FormMark = keyof typeof RESULT;

const markOf = (m: Match, teamId: string): FormMark =>
  m.winning_team_id ? (m.winning_team_id === teamId ? "W" : "L") : m.result_type === "tie" ? "T" : m.result_type === "draw" ? "D" : "NR";

/** The last five that are over, the latest at the end. `newest`: the newest first. */
export const formOf = (newest: readonly Match[], teamId: string) =>
  newest
    .filter((m) => FINISHED_STATUSES.includes(m.status))
    .slice(0, 5)
    .reverse()
    .map((m) => {
      const against = m.team1_id === teamId ? m.team2 : m.team1;
      const mark = markOf(m, teamId);
      return { id: m.id, mark, against, said: [`${RESULT[mark]} against ${against?.name ?? "another team"}`, cardDate(listedAt(m))].filter(Boolean).join(", ") };
    });

/** Its best and worst, each with the match it was in. */
export function recordsOf(stats: TeamStats): { title: string; figure: string; note: string; matchId: string }[] {
  const { highest, lowest, biggestByRuns: runs, biggestByWickets: wickets } = stats;
  const total = (title: string, t: TeamTotal) => ({ title, figure: `${t.runs}/${t.wickets}`, note: `v ${t.opponent}${t.overs === null ? "" : `, ${t.overs} overs`}`, matchId: t.matchId });
  return [
    highest && total("Highest total", highest),
    // The only innings there was is not its lowest too.
    lowest && lowest.matchId !== highest?.matchId ? total("Lowest total", lowest) : null,
    runs && { title: "Biggest win by runs", figure: String(runs.margin), note: `v ${runs.opponent}`, matchId: runs.matchId },
    wickets && { title: "Biggest win by wickets", figure: String(wickets.margin), note: `v ${wickets.opponent}`, matchId: wickets.matchId },
  ].filter((r) => r !== null);
}

/** "4 of 6". */
export const wonOf = ({ played, won }: { played: number; won: number }) => (played ? `${won} of ${played}` : "–");

/** What the figures come from. `all`: there are no older matches. */
export const countedFrom = (matches: number, all: boolean) =>
  all ? `From ${count(matches, "completed match", "completed matches")}.` : `From the last ${count(matches, "completed match", "completed matches")}.`;

// --- its people --------------------------------------------------------------

export const SQUAD_ROLES = [
  ["captain", "Captain"],
  ["vice_captain", "Vice-captain"],
  ["wicket_keeper", "Wicket-keeper"],
  ["player", "Player"],
] as const;

interface InSquad extends SquadOrderRow { role_in_team?: string | null }

const FIRST = ["captain", "vice_captain", "wicket_keeper"];
const rank = (p: InSquad) => (FIRST.includes(p.role_in_team ?? "") ? FIRST.indexOf(p.role_in_team!) : FIRST.length);

/** Captain, vice-captain and keeper, then by name. */
export const inRoleOrder = <P extends InSquad>(squad: readonly P[]): P[] => inSquadOrder(squad).sort((a, b) => rank(a) - rank(b));

const roleOf = (role: string | null | undefined): string | null => (!role || role === "player" ? null : formatPlayerRole(role));

/**
 * What stands under each name: the role, and for who runs the team who has no
 * account yet. The fewer are marked: where most have none, those who have one
 * are marked instead. How many have none is said once, with the way to all of
 * them. `guests`: whom another team has a say over, with that team.
 */
export function squadWords(squad: readonly InSquad[], claims: Readonly<Record<string, PlayerClaim>>, guests: Readonly<Record<string, NamedTeam>> = {}) {
  const without = squad.filter((p) => claims[p.user_id]?.state === "placeholder").length;
  const mostly = without * 2 > squad.length;
  const missing = squad.filter((p) => claims[p.user_id]).length;
  return {
    summary: missing ? `${missing} of ${squad.length} ${missing === 1 ? "is" : "are"} not on OpenScorer yet` : null,
    noteOf: (p: InSquad): string | null => {
      const claim = claims[p.user_id];
      const from = guests[p.user_id];
      const there = from ? `From ${from.name}` : claim?.state === "invited" ? `Invited as ${claim.maskedEmail}, not signed in yet` : claim ? (mostly ? null : "Not on OpenScorer") : mostly ? "On OpenScorer" : null;
      return [roleOf(p.role_in_team), there].filter(Boolean).join(" · ") || null;
    },
  };
}

/** What merging two players would do, or why the server will not do it. `from`: another team, whose player the one who stays is. */
export type Compared = { matches: number; together: number; from?: NamedTeam } | { refused: string };

/** What merging `from` into `to` would do, or why they cannot be one person. */
export function mergeWords(from: string, to: string, compared: Compared): { can: boolean; words: string } {
  if ("refused" in compared) return { can: false, words: compared.refused };
  const { matches, together, from: team } = compared;
  if (together > 0) return { can: false, words: `${from} and ${to} played in the same match, so they are two people.` };
  const does = matches
    ? `${count(matches, "match", "matches")} of ${from} and their places in squads go to ${to}, and the figures add up. The profile of ${from} is removed. This cannot be undone.`
    : `${from} has played no matches, so only their places in squads go to ${to}. The profile of ${from} is removed. This cannot be undone.`;
  return { can: true, words: team ? `${does}\n\n${becomesGuest(to, team)}` : does };
}

// --- what is sent on ---------------------------------------------------------

interface Named { id: string; name: string }

export const teamLinkText = (team: Named, site: string) => `${team.name} on OpenScorer\n${site}/teams/${team.id}`;

/** The squad as a message: a line for each, and where it is kept. */
export const squadText = (team: Named, squad: readonly InSquad[], site: string) =>
  [`${team.name}: squad`, ...inRoleOrder(squad).map((p, i) => `${i + 1}. ${p.user?.full_name ?? "Player"}${roleMark(p.role_in_team)}`), `${site}/teams/${team.id}?tab=squad`].join("\n");

/** For a player added by name: signing in with this email makes the profile theirs. */
export const claimText = (inviter: string | null | undefined, team: Named, email: string, site: string) =>
  `${inviter?.trim() || "Someone"} added you to ${team.name} on OpenScorer\n` +
  `Open ${site}${invitedTo(`/teams/${team.id}?tab=squad`, email)} and sign in with Google using ${email}: your player profile and its matches become yours.`;

/** "#1e3a8a", or null for none. */
export interface Colours { primary: string | null; secondary: string | null }
export const NO_COLOURS: Colours = { primary: null, secondary: null };

/** What a team's colour can be. One that was typed on the site is none of the twelve: without a place of its own it would look as if none were chosen. */
export function colourChoices(was: string | null): { name: string; hex: string | null }[] {
  const hex = was?.toLowerCase();
  const own = hex && !TEAM_COLOR_SWATCHES.some((s) => s.hex === hex) ? [{ name: "As it is", hex }] : [];
  return [{ name: "None", hex: null }, ...own, ...TEAM_COLOR_SWATCHES];
}
