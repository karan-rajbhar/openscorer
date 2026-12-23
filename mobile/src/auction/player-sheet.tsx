import type { ReactNode } from "react";
import type { AuctionRules, PoolPlayer } from "~/lib/auction/types";

interface PlayerSheetOf {
  player: PoolPlayer | null;
  rules: AuctionRules;
  open: boolean;
  onClose: () => void;
  /** Stays in reach: an owner's price and key, or what the auctioneer does with this player. */
  footer?: ReactNode;
}

/** All figures of a player, over the auction, and at its very end the way to their page. */
export function PlayerSheet(_: PlayerSheetOf) {
  return null;
}
