import { SetupPage } from "@/auction/setup/page";
import { Players } from "@/auction/setup/players";
import { PART_TITLE } from "@/auction/setup/words";

export default function PlayersPage() {
  return <SetupPage title={PART_TITLE.players}>{(now) => <Players now={now} />}</SetupPage>;
}
