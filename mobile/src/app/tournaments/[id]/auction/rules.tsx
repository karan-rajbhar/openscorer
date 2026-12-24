import { SetupPage } from "@/auction/setup/page";
import { Rules } from "@/auction/setup/rules";

export default function RulesPage() {
  return <SetupPage>{(now) => <Rules now={now} />}</SetupPage>;
}
