/**
 * What "This is me" shows in the app, and how it says it. What the website
 * says too is in `~/lib/claims/words`. No phone code: tested in
 * `src/lib/app-claims`.
 */
import type { ClaimState, ClaimToAnswer, MyClaim, NamedPlayer, OpenedLink } from "~/lib/claims/types";
import { answeredLine, becomesYours, claimLine, playerLine } from "~/lib/claims/words";
import { cardDate } from "~/lib/dates";
import { leadsTeam } from "~/lib/firebase/who-may";

// --- a player ----------------------------------------------------------------

/** Their figures, large, without what is nought. */
export const tallyOf = ({ matches, runs, wickets }: NamedPlayer): [label: string, value: number][] =>
  ([[matches === 1 ? "Match" : "Matches", matches], [runs === 1 ? "Run" : "Runs", runs], [wickets === 1 ? "Wicket" : "Wickets", wickets]] as [string, number][]).filter(([, n]) => n > 0);

/** The same on a line. */
export const figuresLine = (p: NamedPlayer): string => playerLine({ ...p, teams: [], moreTeams: 0 });

export const matchesLine = (n: number): string => (n ? `${n} ${n === 1 ? "match" : "matches"}` : "No matches yet");

/** Where one may know them from: every team that is told. */
export const teamsLine = ({ teams, moreTeams }: NamedPlayer): string =>
  teams.map((t) => t.name).join(", ") + (moreTeams ? ` and ${moreTeams} more` : "");

export const lastPlayedLine = ({ lastPlayed }: NamedPlayer): string | null => (lastPlayed ? `Last played ${cardDate(lastPlayed)}` : null);

interface TheirPage {
  user: { id: string; full_name: string; avatar_url: string | null };
  teams: readonly { team: { id: string; name: string } }[];
}

/** Teams that are told of one player; the rest are counted. */
const TEAMS_TOLD = 3;

/** A player as their own page has them. */
export const namedOf = ({ user, teams }: TheirPage, figures: { matches: number; runs: number; wickets: number }, lastPlayed: string | null): NamedPlayer => ({
  id: user.id,
  name: user.full_name,
  photo: user.avatar_url,
  teams: teams.slice(0, TEAMS_TOLD).map(({ team }) => ({ id: team.id, name: team.name })),
  moreTeams: Math.max(0, teams.length - TEAMS_TOLD),
  matches: figures.matches,
  runs: figures.runs,
  wickets: figures.wickets,
  lastPlayed,
});

/** What a team's own document says of who runs it. */
export interface RunBy {
  created_by?: string | null;
  captain_id?: string | null;
  vice_captain_id?: string | null;
  club?: { owner_id?: string | null } | null;
}

/**
 * Whether they run every team of that player, as far as the page knows
 * without asking: only then may they give out the player's link. An admin of
 * a club who does not own it finds it on the team's page.
 */
export const runsAll = (teams: readonly { team: RunBy }[], uid: string | undefined): boolean =>
  Boolean(uid) && teams.length > 0 && teams.every(({ team }) => leadsTeam(team, uid!) || team.club?.owner_id === uid);

// --- how it stands -----------------------------------------------------------

/** Above the line that says it (`claimLine`). */
export const claimTitle = ({ state, player }: MyClaim): string =>
  state === "asked" ? `You said you are ${player.name}` : state === "refused" ? "The answer is no" : `${player.name} is you`;

/** Under what is asked: for which teams, and how many more wait. A scorer may run forty. */
export const askedLine = ({ teams }: ClaimToAnswer, more: number): string => {
  const names = teams.map((t) => t.name);
  return [names.length > 2 ? `${names[0]} and ${names.length - 1} more` : names.join(" and "), more ? `${more} more after this` : null].filter(Boolean).join(" · ");
};

/** Asked once more before a no: they cannot ask a second time by themselves. */
export const noMeans = ({ who, player }: ClaimToAnswer): string => `${who.name} is told that ${player.name} is someone else, and cannot ask again.`;

/** For the one who answered. A yes can come too late: somebody else said no, or somebody else is that player. */
export const answerSaid = (claim: ClaimToAnswer, yes: boolean, state: ClaimState): string =>
  yes && state === "refused" ? "This is no longer open." : answeredLine(claim, state);

/** Those left to answer. Once a player is somebody, nobody else is asked about for them. */
export const leftToAnswer = (claims: readonly ClaimToAnswer[], { id, player }: ClaimToAnswer, state: ClaimState): ClaimToAnswer[] =>
  claims.filter((c) => c.id !== id && (state === "asked" || state === "refused" || c.player.id !== player.id));

// --- a player's own link -------------------------------------------------------

/** Under the face, where the figures stand large already: what "That's me" does, and at once. */
export const effectLine = (p: NamedPlayer): string => `${p.matches ? "All of it becomes yours, and so does the place in the squad." : becomesYours(p)} This cannot be undone.`;

/** And how it stands once it is said. */
export const standsLine = (claim: MyClaim): string => (claim.state === "done" && claim.player.matches ? "All of it is yours now." : claimLine(claim));

/** A link that gives nothing any more, and whom to ask. */
export function spentLink({ state, from }: Pick<OpenedLink, "state" | "from">): { title: string; note: string } {
  const who = from ?? "whoever sent it";
  return state === "used"
    ? { title: "This link was used already", note: `If that was not you, tell ${who}.` }
    : { title: "This link no longer works", note: `Ask ${who} for a new one.` };
}

/** What is there within `ms`, else null: nobody is kept waiting for it. */
export const inTime = <T>(work: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([work.catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), ms))]);
