import { Calculator, Image as ImageIcon } from "lucide-react-native";
import { View } from "react-native";
import type { TournamentPage } from "@/data/tournament";
import { List, Row } from "@/ui/list";
import { T } from "@/ui/text";
import { isTournamentOver } from "~/app/tournaments/rules";
import { POINTS_RULE_NOTE } from "~/lib/tournament-standings";
import { PointsTable, TableNotes } from "./points-table";
import type { SheetView } from "./sheet";
import { placesToAsk, tablesOf } from "./table";

export function TableTab({ d, onView }: { d: TournamentPage; onView: (view: SheetView) => void }) {
  const { tournament: t } = d;
  const tables = tablesOf(d);
  const played = tables.some(({ rows }) => rows.some((r) => r.matches_played > 0));
  // Asked while it is open: on points, with matches still to play for them.
  const undecided = played && !isTournamentOver(t.status) && t.tournament_format !== "knockout"
    && placesToAsk(tables[0]?.rows ?? []).length > 0 && tables.some(({ matches }) => matches.some((m) => m.status === "scheduled" || m.status === "live"));
  return (
    <>
      {tables.map((table) => <PointsTable key={table.name ?? ""} of={table} onTeam={(team) => onView({ team })} />)}
      <View style={{ gap: 2, paddingHorizontal: 4 }}>
        <TableNotes rows={tables.flatMap(({ rows }) => rows)} />
        <T v="small" c="muted">{POINTS_RULE_NOTE}</T>
      </View>
      {played ? (
        <List>
          {undecided ? <Row testID="who-can-qualify" icon={Calculator} title="Who can still qualify" onPress={() => onView("chances")} /> : null}
          <Row testID="table-picture" icon={ImageIcon} title="Share the table" onPress={() => onView("picture")} />
        </List>
      ) : null}
    </>
  );
}
