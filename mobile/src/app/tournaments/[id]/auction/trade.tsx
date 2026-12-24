import { SetupPage } from "@/auction/setup/page";
import { Trade } from "@/auction/trade";

export default function TradePage() {
  return <SetupPage title="Trade players">{(now) => <Trade now={now} />}</SetupPage>;
}
