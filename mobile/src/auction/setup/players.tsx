import { Screen } from "@/ui/screen";
import type { LiveAuction } from "../use-live-auction";
import { ToTournament } from "../entry";

export function Players({ now }: { now: LiveAuction }) {
  return <Screen><ToTournament now={now} /></Screen>;
}
