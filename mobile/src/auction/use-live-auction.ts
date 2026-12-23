import { useAuction, useAuctionCommands, type CommandNotice, type Send } from "~/components/auction/use-auction";
import { ownedTeamIds } from "~/lib/auction/engine";
import { summarise, type AuctionSummary } from "~/lib/auction/summary";
import type { AuctionActionType, AuctionDoc, AuctionStatus, LiveDoc, PoolDoc, ResultsDoc } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { useViewerQuery } from "@/data/tournament";

/**
 * `old`: what is shown may be behind. The keys stay on: a bid goes with the
 * state it was made against and is refused if that has moved on, never raised.
 * `none`: nothing gets through, so the keys are off.
 */
export type Line = "good" | "old" | "none";

/** The auction as both its pages have it, once it is there. */
export interface LiveAuction {
  there: "here";
  id: string;
  auction: AuctionDoc;
  pool: PoolDoc | null;
  results: ResultsDoc | null;
  live: LiveDoc | null;
  sum: AuctionSummary;
  /** Of the live document, which is written with each bid and so knows first. */
  status: AuctionStatus;
  line: Line;
  /** The server's clock less the phone's; null until known: no seconds are shown, and nothing waits for them. */
  offset: number | null;
  /** The teams that whoever is signed in bids for. */
  mine: string[];
  send: Send;
  busy: AuctionActionType | null;
  /** Said beside the keys, never in a toast. */
  notice: CommandNotice | null;
  refresh: () => void;
}

export interface NotThere {
  /** `missing`: this tournament has none. `failed`: nothing answers. */
  there: "loading" | "missing" | "failed";
  refresh: () => void;
}

const NOTHING = { auction: null, pool: null, results: null, live: null };

/** One for a page: two would listen twice. */
export function useLiveAuction(id: string): LiveAuction | NotThere {
  const { user } = useAuth();
  const now = useAuction(id, NOTHING);
  const { auction, pool, results, live, refresh } = now;
  const commands = useAuctionCommands(id, live, refresh, { inline: true });
  if (!auction) return { there: now.loaded ? "missing" : now.status === "error" ? "failed" : "loading", refresh };
  return {
    there: "here",
    id, auction, pool, results, live, refresh, ...commands,
    sum: summarise(auction, pool, results, live),
    status: live?.status ?? auction.status,
    line: "good",
    offset: null,
    mine: user ? ownedTeamIds(auction, user.id) : [],
  };
}

/** Whether whoever is signed in runs the tournament; undefined until the server has said. */
export function useOrganiser(id: string): boolean | undefined {
  const { user, loading } = useAuth();
  const viewer = useViewerQuery(id);
  if (loading) return undefined;
  return user ? viewer.data?.organiser : false;
}
