import { useLocalSearchParams } from "expo-router";
import { Trophy } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useTournamentPage, type Standing, type TournamentPage } from "@/data/pages";
import { MatchCard } from "@/matches/match-card";
import { Card } from "@/ui/card";
import { span } from "@/ui/dates";
import { Detail } from "@/ui/detail";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { matchFormatLabel } from "~/lib/cricket";

export default function Tournament() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Detail query={useTournamentPage(id)} what="tournament" icon={Trophy}>{(d) => <Page {...d} />}</Detail>;
}

function Page({ tournament: t, table, matches }: TournamentPage) {
  const [tab, setTab] = useState<"matches" | "table">("matches");
  const facts = [span(t.start_date, t.end_date), t.venue, matchFormatLabel(t as never)].filter(Boolean).join(" · ");
  return (
    <>
      <View style={{ gap: 4 }}>
        <T v="title" accessibilityRole="header">{t.name}</T>
        <T v="small" c="muted">{facts}</T>
      </View>
      {table.length > 0 && <Segmented label="What to show" value={tab} onChange={setTab} items={[{ value: "matches", label: "Matches" }, { value: "table", label: "Points table" }]} />}
      {tab === "table" ? <Table rows={table} /> : matches.length ? matches.map((m) => <MatchCard key={m.id} match={m} />) : <T c="muted" center>No matches yet.</T>}
    </>
  );
}

const NUM = { width: 32, textAlign: "right" } as const;

function Table({ rows }: { rows: Standing[] }) {
  const colors = useColors();
  return (
    <Card style={{ overflow: "hidden" }}>
      <View style={{ flexDirection: "row", gap: 4, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.muted }}>
        <T v="tiny" c="muted" style={{ flex: 1 }}>Team</T>
        {["P", "W", "L"].map((h) => <T key={h} v="tiny" c="muted" style={NUM}>{h}</T>)}
        <T v="tiny" c="muted" style={{ ...NUM, width: 58 }}>NRR</T>
        <T v="tiny" c="muted" style={NUM}>Pts</T>
      </View>
      {rows.map((r, i) => (
        <Press key={r.id} onPress={() => go(`/teams/${r.team_id}`)} accessibilityLabel={`${i + 1}. ${r.team?.name}, ${r.points} points from ${r.matches_played} matches`}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 16, minHeight: 52, borderTopWidth: 1, borderTopColor: colors.border }}>
            <T v="small" c="muted" figures style={{ width: 22 }}>{i + 1}</T>
            <T v="label" numberOfLines={2} style={{ flex: 1 }}>{r.team?.name ?? "Team"}</T>
            <T v="small" figures style={NUM}>{r.matches_played}</T><T v="small" figures style={NUM}>{r.wins}</T><T v="small" figures style={NUM}>{r.losses}</T>
            <T v="small" c="muted" figures style={{ ...NUM, width: 58 }}>{r.net_run_rate === null ? "–" : `${r.net_run_rate > 0 ? "+" : ""}${Number(r.net_run_rate).toFixed(2)}`}</T>
            <T v="strong" figures style={NUM}>{r.points}</T>
          </View>
        </Press>
      ))}
    </Card>
  );
}
