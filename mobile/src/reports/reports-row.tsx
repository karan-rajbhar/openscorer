import { Flag } from "lucide-react-native";
import { useKeptFresh, useOpened } from "@/data/in-front";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { waitingLine } from "~/lib/reports/shown";
import { useReportsWaiting } from "~/lib/reports/use-reading";

/** On More: the way to the reports for who reads them, with how many wait. Nothing for everybody else. */
export function ReportsRow() {
  const { query, waiting, freshMs } = useReportsWaiting(useOpened());
  useKeptFresh([[query, freshMs]]);
  if (waiting === null) return null;
  return <List><Row icon={Flag} title="Reports" note={waitingLine(waiting)} onPress={() => go("/reports")} /></List>;
}
