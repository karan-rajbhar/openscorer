import * as account from "~/app/account/actions";
import * as blocked from "~/app/blocked/actions";
import * as clubs from "~/app/clubs/actions";
import { getClubMembers } from "~/app/clubs/club-members";
import * as clubTeams from "~/app/clubs/club-teams";
import * as clubViewer from "~/app/clubs/club-viewer";
import * as dashboard from "~/app/dashboard/actions";
import * as follows from "~/app/follows/actions";
import * as invitations from "~/app/invitations/actions";
import * as matchClub from "~/app/matches/club";
import * as mutations from "~/app/matches/mutations";
import * as queries from "~/app/matches/queries";
import * as reschedule from "~/app/matches/reschedule";
import * as streamers from "~/app/matches/streamers";
import * as streamLinks from "~/app/overlay/channel/actions";
import { getLinkCode } from "~/app/overlay/link-code";
import * as sponsors from "~/app/overlay/sponsor-actions";
import * as players from "~/app/players/actions";
import * as claims from "~/app/players/claims";
import * as reports from "~/app/reports/actions";
import * as search from "~/app/search/actions";
import * as teams from "~/app/teams/actions";
import { getTeamViewer } from "~/app/teams/team-viewer";
import * as terms from "~/app/terms/actions";
import * as tournaments from "~/app/tournaments/actions";
import * as auctions from "~/app/tournaments/auction-actions";
import * as brackets from "~/app/tournaments/bracket-actions";
import * as tournamentScorers from "~/app/tournaments/scorers";
import * as tournamentViewer from "~/app/tournaments/viewer";

/**
 * What the phone apps may call: the website's own server actions, under
 * names that stay the same from one release to the next (an installed app is
 * older than the server it talks to). Every one is open to anybody, so each
 * checks what it is sent and who sent it itself.
 *
 * An app in people's hands calls these by name: do not rename or remove one,
 * or change what it takes, while such an app is in use.
 */
export const APP_ACTIONS = {
  account,
  blocked,
  clubs: { ...clubs, ...clubTeams, ...clubViewer, getClubMembers },
  dashboard,
  follows,
  invitations,
  matches: {
    ...queries,
    ...mutations,
    ...reschedule,
    ...matchClub,
    ...streamers,
  },
  // What goes on the picture of a stream is sent by commands
  // (`/api/overlay/command`).
  overlay: { ...streamLinks, ...sponsors, getLinkCode },
  players: { ...players, ...claims },
  reports,
  search,
  teams: { ...teams, getTeamViewer },
  terms,
  tournaments: {
    ...tournaments,
    ...brackets,
    ...tournamentScorers,
    ...tournamentViewer,
    // Setting an auction up and finishing it off. The bidding goes by
    // commands (`/api/auction/command`).
    ...auctions,
  },
};

export type AppActions = typeof APP_ACTIONS;

type Action = (...args: unknown[]) => Promise<unknown>;

/** Its own keys only: not `constructor` and the like. */
const has = (o: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(o, key);

/** The action of that name; null when there is none. */
export function appAction(area: string, name: string): Action | null {
  if (!has(APP_ACTIONS, area)) return null;
  const actions = APP_ACTIONS[area as keyof AppActions] as Record<
    string,
    unknown
  >;
  const action = has(actions, name) ? actions[name] : null;
  return typeof action === "function" ? (action as Action) : null;
}
