import { View } from "react-native";
import type { AuctionSummary, SquadPlayer } from "~/lib/auction/summary";
import type { AuctionRules } from "~/lib/auction/types";

interface SquadsOf {
  sum: AuctionSummary;
  rules: AuctionRules;
  /** One's own teams, which come first. */
  first?: readonly string[];
  /** The team that holds the bid. */
  holder?: string | null;
  onPlayer?: (player: SquadPlayer) => void;
}

/** The teams with what each has left; opened, whom it has and for how much. */
export function Squads(_: SquadsOf) {
  return <View />;
}
