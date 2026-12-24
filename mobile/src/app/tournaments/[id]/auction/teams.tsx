import { SetupPage } from "@/auction/setup/page";
import { Teams } from "@/auction/setup/teams";
import { PART_TITLE } from "@/auction/setup/words";

export default function TeamsPage() {
  return <SetupPage title={PART_TITLE.teams}>{(now) => <Teams now={now} />}</SetupPage>;
}
