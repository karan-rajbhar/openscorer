import type { TournamentPage } from "../data/tournament";
import { isTournamentOver } from "~/app/tournaments/rules";
import { ownedTeamIds } from "~/lib/auction/engine";
import type { AuctionDoc } from "~/lib/auction/types";

/** The rows that lead to the auction, by its state and who is looking. No phone code: tested in `src/lib/app-auction`. */

type Of = Pick<TournamentPage, "tournament" | "matches">;

/** On the Overview, until it is over and the first match has begun. Null: there is nothing to lead to. */
export function entryPlace({ tournament: { status, auction_status: state }, matches }: Of): "overview" | "teams" | null {
  if (!state || (state === "setup" && isTournamentOver(status))) return null;
  return state === "finished" && matches.some((m) => m.status !== "scheduled") ? "teams" : "overview";
}

/** "Bid for Thunder"; null for who owns no team, and where the auctioneer takes every bid. */
export function bidFor({ teams, rules }: Pick<AuctionDoc, "teams" | "rules">, mine: readonly string[]): string | null {
  const names = teams.filter((t) => mine.includes(t.id)).map((t) => t.name);
  if (!names.length || !rules.owner_bidding) return null;
  return `Bid for ${names.length > 2 ? `your ${names.length} teams` : names.join(" and ")}`;
}

export interface EntryRow {
  title: string;
  note?: string;
  to: string;
}

/** `auction`: read for who is signed in, as only it says who owns a team. */
export function entryRows({ tournament: t }: Of, who: { organiser: boolean; auction?: AuctionDoc | null; userId?: string }): EntryRow[] {
  const board = `/tournaments/${t.id}/auction`;
  const run = `${board}/run`;
  const over = isTournamentOver(t.status);
  const mine = who.auction ? ownedTeamIds(who.auction, who.userId) : [];
  if (t.auction_status === "setup") {
    return [
      ...(who.organiser ? [{ title: "Get the auction ready", to: run }] : []),
      ...(mine.length ? [{ title: "The player auction is coming", note: "Look at the players, mark whom you want", to: board }] : []),
    ];
  }
  // Left running when the tournament was closed, it is over too.
  if (t.auction_status === "finished" || over) return [{ title: "The player auction", note: "Who went where, and for how much", to: who.organiser && !over ? run : board }];
  const on = "The player auction is on";
  if (!mine.length) return [who.organiser ? { title: on, note: "Run the auction", to: run } : { title: on, note: "Follow the bids", to: board }];
  return [
    { title: on, note: (who.auction && bidFor(who.auction, mine)) ?? "Your money and your list", to: board },
    ...(who.organiser ? [{ title: "Run the auction", to: run }] : []),
  ];
}
