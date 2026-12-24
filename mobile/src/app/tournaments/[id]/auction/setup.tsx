import { PARTS } from "@/auction/links";
import { SetupPage } from "@/auction/setup/page";
import { PartRows } from "@/auction/setup/part-rows";
import { Screen } from "@/ui/screen";

/** Everything the auction is made of, to change it while it runs. */
export default function AllPartsPage() {
  return <SetupPage title="Rules, teams and players">{(now) => <Screen><PartRows now={now} parts={PARTS} /></Screen>}</SetupPage>;
}
