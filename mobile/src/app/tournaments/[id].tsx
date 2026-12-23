import { useLocalSearchParams } from "expo-router";
import { Trophy } from "lucide-react-native";
import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { useTournamentPage, type Standing, type TournamentPage } from "@/data/tournament";
import { MatchCard } from "@/matches/match-card";
import { Card } from "@/ui/card";
import { span } from "@/ui/dates";
import { Detail } from "@/ui/detail";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { Swipe } from "@/ui/swipe";
import { Segmented } from "@/ui/tabs";
import { Num } from "@/ui/num";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { matchFormatLabel } from "~/lib/cricket";

export default function Tournament() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Detail query={useTournamentPage(id)} what="tournament" icon={Trophy}>{(d) => <Page {...d} />}</Detail>;
}

const TABS = [{ value: "matches", label: "Matches" }, { value: "table", label: "Points table" }] as const;

function Page({ tournament: t, table, matches }: TournamentPage) {
  const [tab, setTab] = useState<"matches" | "table">("matches");
  const facts = [span(t.start_date, t.end_date), t.venue, matchFormatLabel(t as never)].filter(Boolean).join(" · ");
  return (
    <>
      <View style={{ gap: 4 }}>
        <T v="title" accessibilityRole="header">{t.name}</T>
        <T v="small" c="muted">{facts}</T>
      </View>
      {table.length > 0 && <Segmented label="What to show" value={tab} onChange={setTab} items={TABS} />}
      <Swipe items={table.length > 0 ? TABS : []} value={tab} onChange={setTab} style={{ gap: 14 }}>
        {tab === "table" ? <Table rows={table} /> : matches.length ? matches.map((m) => <MatchCard key={m.id} match={m} />) : <T c="muted" center>No matches yet.</T>}
      </Swipe>
    </>
  );
}


function Table({ rows }: { rows: Standing[] }) {
  const { width, fontScale } = useWindowDimensions();
  // Too narrow for "Metropolitan" beside six figures: the short name.
  const tight = width / Math.min(fontScale, 1.4) < 340;
  const colors = useColors();
  return (
    <Card style={{ overflow: "hidden" }}>
      <View style={{ flexDirection: "row", gap: 4, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.muted }}>
        <T v="tiny" c="muted" style={{ flex: 1 }}>Team</T>
        {["P", "W", "L"].map((h) => <Num w={26} key={h} v="tiny" c="muted">{h}</Num>)}
        <Num w={54} v="tiny" c="muted">NRR</Num>
        <Num w={26} v="tiny" c="muted">Pts</Num>
      </View>
      {rows.map((r, i) => (
        <Press key={r.id} onPress={() => go(`/teams/${r.team_id}`)} accessibilityLabel={`${i + 1}. ${r.team?.name}, ${r.points} points from ${r.matches_played} matches`}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 16, minHeight: 52, borderTopWidth: 1, borderTopColor: colors.border }}>
            <T v="small" c="muted" figures style={{ width: 22 }}>{i + 1}</T>
            <T v="label" numberOfLines={2} style={{ flex: 1 }}>{(tight ? r.team?.short_name : null) || r.team?.name || "Team"}</T>
            <Num w={26} v="small">{r.matches_played}</Num><Num w={26} v="small">{r.wins}</Num><Num w={26} v="small">{r.losses}</Num>
            <Num w={54} v="small" c="muted">{r.net_run_rate === null ? "–" : `${r.net_run_rate > 0 ? "+" : ""}${Number(r.net_run_rate).toFixed(2)}`}</Num>
            <Num w={26} v="strong">{r.points}</Num>
          </View>
        </Press>
      ))}
    </Card>
  );
}
