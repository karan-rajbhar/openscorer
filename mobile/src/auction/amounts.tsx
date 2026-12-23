import { View } from "react-native";
import type { AuctionRules, LiveLot } from "~/lib/auction/types";

interface AmountsOf {
  rules: AuctionRules;
  lot: LiveLot;
  /** What the key beside it would bid; null: the next step. */
  value: number | null;
  onChange: (amount: number | null) => void;
  /** For the team it is about, where one person has two. */
  label?: string;
}

/**
 * What to bid: the next step, three jumps, and "Other". A tap only sets what
 * the key says, it sends nothing.
 */
export function Amounts(_: AmountsOf) {
  return <View />;
}
