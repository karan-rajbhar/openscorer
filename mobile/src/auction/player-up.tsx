import { View } from "react-native";
import type { AuctionDoc, LiveLot, PoolPlayer } from "~/lib/auction/types";

interface PlayerUpOf {
  lot: LiveLot;
  player: PoolPlayer | null;
  auction: AuctionDoc;
  /** On the auctioneer's page, where the room is for the keys. */
  small?: boolean;
  /** Opens their figures. Never their page: the bidding goes on. */
  onPress?: () => void;
}

/** Who is up: photo, name, role and the four figures that say most. No price. */
export function PlayerUp(_: PlayerUpOf) {
  return <View />;
}
