import { useLocalSearchParams } from "expo-router";
import { Board } from "@/auction/board";
import { WhenThere } from "@/auction/when-there";

/** What everybody follows, and where owners bid. */
export default function AuctionPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <WhenThere id={id}>{(now) => <Board now={now} />}</WhenThere>;
}
