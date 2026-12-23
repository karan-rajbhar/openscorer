import { useLocalSearchParams } from "expo-router";
import { Run } from "@/auction/run";
import { useLiveAuction } from "@/auction/use-live-auction";

export default function RunPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useLiveAuction(id);
  return now.there === "here" ? <Run now={now} /> : null;
}
