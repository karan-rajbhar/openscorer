import { useLocalSearchParams } from "expo-router";
import { Board } from "@/auction/board";
import { useLiveAuction } from "@/auction/use-live-auction";

export default function AuctionPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useLiveAuction(id);
  return now.there === "here" ? <Board now={now} /> : null;
}
