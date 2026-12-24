import { SetupPage } from "@/auction/setup/page";
import { Rules } from "@/auction/setup/rules";
import { PART_TITLE } from "@/auction/setup/words";

export default function RulesPage() {
  return <SetupPage title={PART_TITLE.rules}>{(now) => <Rules now={now} />}</SetupPage>;
}
