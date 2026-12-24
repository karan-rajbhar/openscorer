import { SetupPage } from "@/auction/setup/page";
import { Players } from "@/auction/setup/players";

export default function PlayersPage() {
  return <SetupPage>{(now) => <Players now={now} />}</SetupPage>;
}
