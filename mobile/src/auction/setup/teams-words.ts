import type { PendingOwner } from "~/lib/auction/store";
import { summarise, type TeamSummary } from "~/lib/auction/summary";
import type { AuctionStatus, AuctionTeam, LiveDoc } from "~/lib/auction/types";
import { inShort, listed } from "~/lib/claims/words";
import type { LiveAuction } from "../use-live-auction";

/** The teams of an auction and who bids for them, in words. No phone code: tested in `src/lib/app-auction`. */

/** Under a team's name: who bids for it. `invited`: by email, and not signed in yet; undefined until it is known. */
export function ownersSaid({ owners }: Pick<AuctionTeam, "owners">, invited: readonly string[] | undefined): string | null {
  const lines = [
    ...(owners.length > 0 ? [`${owners.length === 1 ? "Owner" : "Owners"}: ${listed(owners.map((o) => o.name ?? "somebody"))}`] : []),
    ...(invited?.length ? [invited.length === 1 ? `${invited[0]} has not signed in yet` : `${invited.length} invited have not signed in yet`] : []),
  ];
  return lines.length > 0 ? lines.join("\n") : invited ? "No owner yet" : null;
}

/** Who was asked to bid for a team and has not signed in yet. Asked by two organisers, they stand there once: `ids` go together. */
export function askedFor(invites: readonly PendingOwner[], teamId: string): { email: string; ids: string[] }[] {
  const own = invites.filter((i) => i.team_id === teamId);
  return [...new Set(own.map((i) => i.email))].map((email) => ({ email, ids: own.filter((i) => i.email === email).map((i) => i.invite_id) }));
}

/** What was tapped in the list of teams. All else is as the auction has it: another organiser changes it too. */
export interface Tapped {
  changes: Readonly<Record<string, boolean>>;
  /** The tournament's teams before one was added from here: who came in since is meant to take part. */
  before: readonly string[] | null;
}

/** Whom to save. Of the tournament's teams only: with one that has left it the server would take none of them. */
export const tickedOf = (inTournament: readonly string[], inAuction: readonly string[], { changes, before }: Tapped): string[] =>
  inTournament.filter((id) => changes[id] ?? (inAuction.includes(id) || (before !== null && !before.includes(id))));

/** One that was just saved, by the name it goes by now. */
export type SavedTeam = Omit<AuctionTeam, "owners">;

/** The auction as the server has it once these are saved, with the owners they had. */
export function withTeams(now: LiveAuction, saved: readonly SavedTeam[]): LiveAuction {
  const teams = saved.map((team) => ({ ...team, owners: now.auction.teams.find((t) => t.id === team.id)?.owners ?? [] }));
  const auction = { ...now.auction, teams };
  return { ...now, auction, sum: summarise(auction, now.pool, now.results, now.live) };
}

/** What the teams left out lose with it; null when that is nothing. */
export function lostSaid(out: readonly TeamSummary[]): string | null {
  const lose = out.filter(({ team, players }) => team.owners.length + players.length > 0);
  if (lose.length === 0) return null;
  const sum = (of: (t: TeamSummary) => unknown[]) => lose.reduce((n, t) => n + of(t).length, 0);
  const [owners, players] = [sum((t) => t.team.owners), sum((t) => t.players)];
  const what = [
    ...(owners > 0 ? [`${lose.length === 1 ? "its" : "their"} ${owners === 1 ? "owner" : "owners"}`] : []),
    ...(players > 0 ? [players === 1 ? "1 player, who goes back to the list" : `${players} players, who go back to the list`] : []),
  ];
  return `${inShort(lose.map((t) => t.team.name))} ${lose.length === 1 ? "loses" : "lose"} ${listed(what)}.`;
}

/** Teams of the auction that have left the tournament meanwhile: saved again, it is without them. */
export const goneSaid = (names: readonly string[]): string | null =>
  names.length === 0 ? null : `${inShort(names)} ${names.length === 1 ? "is no longer in the tournament and leaves" : "are no longer in the tournament and leave"} the auction.`;

/** The tournament's teams that are not in the auction. */
export const leftOutSaid = (names: readonly string[]): string | null =>
  names.length === 0 ? null : `${inShort(names)} ${names.length === 1 ? "is in the tournament and does" : "are in the tournament and do"} not take part.`;

/** Teams whose captains asked for a place, by the link they were sent: they are in the tournament once the organiser says yes. */
export const askingSaid = (names: readonly string[]): { title: string; note: string } | null =>
  names.length === 0 ? null : {
    title: names.length === 1 ? "A team wants to play" : `${names.length} teams want to play`,
    note: `${inShort(names)}. Accept ${names.length === 1 ? "it" : "them"} in the tournament first`,
  };

/** Why no team can be taken in or out any more; null while one can. */
export const fixedSaid = (status: AuctionStatus): string | null =>
  status === "setup" ? null : "The teams are fixed since the auction started. To change them, start the bidding over: under ⋯ on the auctioneer's page.";

/** While the rules let no owner bid: what one is for, and whether the rules can be changed now (`open`). Null once nobody bids any more. */
export function ownersOffSaid({ status, live }: { status: AuctionStatus; live: Pick<LiveDoc, "lot"> | null }): { text: string; open: boolean } | null {
  if (status === "finished") return null;
  const open = !live?.lot;
  return { text: `An owner bids for their team from their own phone. For now the auctioneer enters every bid.${open ? "" : " Sell or pass the player on the block, then let owners bid."}`, open };
}
