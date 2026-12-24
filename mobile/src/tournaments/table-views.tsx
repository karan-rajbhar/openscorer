import { Image as ImageIcon, Link2 } from "lucide-react-native";
import { useRef, useState, type ComponentRef } from "react";
import { useWindowDimensions, View } from "react-native";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { List } from "@/ui/list";
import { IN_SHEET, Swipe } from "@/ui/swipe";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius, TOUCH, useColors } from "@/ui/theme";
import type { TournamentPage } from "@/data/tournament";
import { factsOf } from "./page";
import { TABLE_PICTURE_WIDTH, TablePicture } from "./points-table";
import { shareTable, shareTournament } from "./share";
import { chancesOf, nameOf, placesToAsk, tablesOf, type Chance } from "./table";

/** As a `Row`, which cuts what stands under its title after two lines: here that is the answer. */
function ChanceRow({ of: { row, state, words } }: { of: Chance }) {
  return (
    <View style={{ minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
      <Crest name={nameOf(row)} short={row.team?.short_name} url={row.team?.logo_url} size={36} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="strong" numberOfLines={2}>{nameOf(row)}</T>
        <T v="small" c="muted">{words}</T>
      </View>
      {state === "open" ? <T v="small" c="muted" figures>{row.points} pts</T> : <View><Chip label={state === "in" ? "In" : "Out"} tone={state === "in" ? "good" : "neutral"} /></View>}
    </View>
  );
}

/** Who can still qualify, for as many places as asked. */
export function ChancesView({ d }: { d: TournamentPage }) {
  const tables = tablesOf(d).filter(({ left }) => left);
  const places = placesToAsk(tables[0]?.rows ?? []);
  const [spots, setSpots] = useState(places.includes(2) ? 2 : 1);
  const choices = places.map((n) => ({ value: String(n), label: n === 1 ? "First" : `Top ${n}` }));
  const choose = (v: string) => setSpots(Number(v));
  return (
    <>
      {places.length > 1 ? <Segmented label="How many qualify" items={choices} value={String(spots)} onChange={choose} /> : null}
      <Swipe items={choices} value={String(spots)} onChange={choose} style={IN_SHEET}>
        {tables.map((table) => (
          <View key={table.name ?? ""} style={{ gap: 8 }}>
            {table.name ? <T v="strong">{table.name}</T> : null}
            <List>{chancesOf(table, spots).map((of) => <ChanceRow key={of.row.team_id} of={of} />)}</List>
          </View>
        ))}
        <T v="small" c="muted">Teams level on points are split by net run rate.</T>
      </Swipe>
    </>
  );
}

export function TablePictureView({ d, onClose }: { d: TournamentPage; onClose: () => void }) {
  const colors = useColors();
  const { width, height } = useWindowDimensions();
  const picture = useRef<ComponentRef<typeof View>>(null);
  const [tall, setTall] = useState(0);
  const [busy, setBusy] = useState(false);
  const scale = Math.min(1, (Math.min(width, 640) - 32) / TABLE_PICTURE_WIDTH, tall ? (height * 0.55) / tall : 1);
  // Closed only when it is sent: an iPhone's share sheet stands on this one.
  const send = (work: Promise<void>) => {
    setBusy(true);
    void work.catch(() => undefined).then(() => {
      setBusy(false);
      onClose();
    });
  };
  return (
    <>
      <View accessible accessibilityRole="image" accessibilityLabel={`The table of ${d.tournament.name}`} style={{ alignSelf: "center", width: TABLE_PICTURE_WIDTH * scale + 2, height: tall * scale + 2, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
        <View style={{ position: "absolute", top: 0, left: 0, width: TABLE_PICTURE_WIDTH, transformOrigin: "top left", transform: [{ scale }] }}>
          <TablePicture ref={picture} title={d.tournament.name} facts={factsOf(d.tournament)} tables={tablesOf(d)} onLayout={(e) => setTall(e.nativeEvent.layout.height)} />
        </View>
      </View>
      <Button testID="share-table" wide icon={ImageIcon} label="Share the picture" busy={busy} onPress={() => send(shareTable(picture, d.tournament))} />
      <Button wide look="outline" icon={Link2} label="Share the link" disabled={busy} onPress={() => send(shareTournament(d.tournament, "table"))} />
    </>
  );
}
