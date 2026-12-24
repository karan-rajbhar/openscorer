import { Swords } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Crest } from "@/ui/avatar";
import { Card } from "@/ui/card";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useHeadToHeadQuery } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";
import { MatchRows } from "./match-rows";
import { recordOf, type SideRecord } from "./record";

/** The two sides against each other so far. Reads their matches, so only once it is `asked` for. */
export function Meetings({ match, asked = false }: { match: Match; asked?: boolean }) {
  const [open, setOpen] = useState(asked);
  if (open) return <><SectionTitle title="Head to head" /><Found match={match} /></>;
  return (
    <List>
      <Row icon={Swords} title="Head to head" note={`${match.team1.name} and ${match.team2.name} so far`} onPress={() => setOpen(true)} />
    </List>
  );
}

function Found({ match }: { match: Match }) {
  const found = useHeadToHeadQuery(match.team1.id, match.team2.id);
  if (loadState(found) === "loading") return <><Bone height={120} round={radius.lg} /><Bone height={74} round={radius.lg} /></>;
  if (!found.data) return <CouldNotLoad what="their matches" error={found.error} onRetry={() => void found.refetch()} />;
  const record = recordOf(match, found.data);
  if (!record) return <Card style={{ padding: 16 }}><T c="muted">{match.status === "scheduled" ? "They have not met before." : "They had not met before this match."}</T></Card>;
  return (
    <>
      {record.wins[0] + record.wins[1] + record.others > 0 && <Balance match={match} record={record} />}
      <MatchRows matches={[...record.next, ...record.past]} />
    </>
  );
}

function Balance({ match: { team1, team2 }, record: { wins, others, line, streak, spoken } }: { match: Match; record: SideRecord }) {
  const colors = useColors();
  const crest = (t: Match["team1"]) => <Crest name={t.name} short={t.short_name} url={t.logo_url} size={40} />;
  const parts = [{ n: wins[0], paint: colors.series1 }, { n: others, paint: colors.input }, { n: wins[1], paint: colors.series2 }];
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <View accessible accessibilityLabel={spoken} style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          {crest(team1)}
          <T v="title" figures>{wins[0]}</T>
          <T v="small" c="muted" center style={{ flex: 1 }}>{line}</T>
          <T v="title" figures>{wins[1]}</T>
          {crest(team2)}
        </View>
        <View style={{ flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden", gap: 2 }}>
          {parts.map((p, i) => p.n > 0 && <View key={i} style={{ flex: p.n, backgroundColor: p.paint }} />)}
        </View>
      </View>
      {streak && <T v="small" c="muted">{streak}</T>}
    </Card>
  );
}
