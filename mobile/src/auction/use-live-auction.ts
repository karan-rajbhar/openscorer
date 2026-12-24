import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useAuction, useAuctionCommands, type AuctionCommands } from "~/components/auction/use-auction";
import { ownedTeamIds } from "~/lib/auction/engine";
import { summarise, type AuctionSummary } from "~/lib/auction/summary";
import type { AuctionDoc, AuctionStatus, LiveDoc, PoolDoc, ResultsDoc } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { useKeepConnectionWarm } from "~/lib/hooks/useKeepConnectionWarm";
import { useWakeLock } from "~/lib/hooks/useWakeLock";
import { useViewerQuery } from "../data/tournament";
import { cameThrough, lineDown, watchLine } from "../matches/line";
import { heardChange, serverAhead, watchServerClock } from "./server-clock";
import { noticeOf } from "./words";

/**
 * `old`: what is shown may be behind. The keys stay on: a bid goes with the
 * state it was made against and is refused if that has moved on, never raised.
 * `none`: nothing gets through, so the keys are off.
 */
export type Line = "good" | "old" | "none";

/** The auction as both its pages have it, once it is there. What went wrong with a tap (`notice`) is said beside the keys, never in a toast. */
export interface LiveAuction extends AuctionCommands {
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
  refresh: () => void;
}

export interface NotThere {
  /** `missing`: this tournament has none. `failed`: nothing answers. */
  there: "loading" | "missing" | "failed";
  refresh: () => void;
}

const NOTHING = { auction: null, pool: null, results: null, live: null };
const never = () => () => undefined;

/** One for a page: two would listen twice. `runs`: it is the auctioneer's. */
export function useLiveAuction(id: string, { runs = false }: { runs?: boolean } = {}): LiveAuction | NotThere {
  const { user } = useAuth();
  const { auction, pool, results, live, loaded, status: heard, refresh } = useAuction(id, NOTHING);
  const commands = useAuctionCommands(id, live, refresh, { inline: true });
  const status = live?.status ?? auction?.status;
  const begun = status === "live" || status === "paused";

  // Asked while it loads too, so that the seconds come with the first price.
  const offset = useSyncExternalStore(begun || !loaded ? watchServerClock : never, serverAhead);
  const stamp = live?.updated_at;
  useEffect(() => {
    if (stamp) heardChange(stamp);
  }, [stamp]);
  const down = useSyncExternalStore(begun ? watchLine : never, lineDown);
  // The keys are on with the new price, and not only when the line is asked next.
  useEffect(() => {
    if (stamp && heard === "connected") cameThrough();
  }, [stamp, heard]);

  const mine = auction && user ? ownedTeamIds(auction, user.id) : [];
  // Who only follows it may let the screen go dark.
  const works = status === "live" && (runs || mine.length > 0);
  useWakeLock(works);
  // Between two players as well: the first tap after a long talk is the one that waits.
  useKeepConnectionWarm(works && (runs || auction?.rules.owner_bidding === true));

  // Not again with each bid: it is the same until somebody else is up.
  const up = live?.lot?.player_id;
  const name = live?.lot?.name;
  const sum = useMemo(
    () => auction && summarise(auction, pool, results, up && name !== undefined ? { lot: { player_id: up, name } } : null),
    [auction, pool, results, up, name],
  );

  // All four, or it would look for a moment as if nobody was up.
  if (!auction || !status || !sum || !loaded) {
    // Without a line the phone's own store answers, which is empty.
    const there = loaded && heard === "connected" ? "missing" : loaded || heard === "error" ? "failed" : "loading";
    return { there, refresh };
  }
  return {
    there: "here",
    id, auction, pool, results, live, sum, status, offset, mine, refresh,
    ...commands,
    notice: noticeOf(commands.notice),
    line: begun && down ? "none" : heard === "connected" ? "good" : "old",
  };
}

/** Whether whoever is signed in runs the tournament; undefined until the server has said. */
export function useOrganiser(id: string): boolean | undefined {
  const { user, loading } = useAuth();
  const { data } = useViewerQuery(id);
  if (loading || (user && data === undefined)) return undefined;
  // Null: the server knows neither them nor the tournament.
  return Boolean(user && data?.organiser);
}
