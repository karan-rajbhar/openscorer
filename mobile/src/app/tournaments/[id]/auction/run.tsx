import { useLocalSearchParams } from "expo-router";
import { Organisers } from "@/auction/organisers";
import { Run } from "@/auction/run";
import { WhenThere } from "@/auction/when-there";

/** The auctioneer's. */
export default function RunPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Started over, it is another auction: a tap still on its way was about the last one, and would hold up all others.
  return <Organisers id={id}>{() => <WhenThere id={id} runs>{(now) => <Run key={now.auction.run} now={now} />}</WhenThere>}</Organisers>;
}
