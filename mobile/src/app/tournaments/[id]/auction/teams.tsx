import { SetupPage } from "@/auction/setup/page";
import { Teams } from "@/auction/setup/teams";

export default function TeamsPage() {
  return <SetupPage>{(now) => <Teams now={now} />}</SetupPage>;
}
