import { SetupPage } from "@/auction/setup/page";
import { Trade } from "@/auction/trade";

export default function TradePage() {
  return <SetupPage>{(now) => <Trade now={now} />}</SetupPage>;
}
