import { View } from "react-native";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { T } from "@/ui/text";
import { tossSentence } from "~/lib/cricket";
import { cardDate, timeOfDay } from "~/lib/dates";
import type { Match } from "~/lib/match-types";
import { AwardCard } from "./award";
import { bestOf } from "./best";
import { BestSides } from "./best-sides";
import { LiveNow } from "./live-now";
import { isLive } from "./match-words";

/** What matters of a match now: the play itself, or who decided it. */
export function Summary({ match }: { match: Match }) {
  const teams = [match.team1, match.team2];
  const toss = match.toss_winner_team_id ? tossSentence((match.toss_winner_team_id === match.team2_id ? match.team2 : match.team1).name, match.toss_decision) : null;
  const details: [string, string | null | undefined][] = [
    ["When", match.scheduled_at ? `${cardDate(match.scheduled_at)}, ${timeOfDay(match.scheduled_at)}` : null],
    ["Ground", match.venue],
    ["Toss", toss],
    ["Umpires", [match.umpire1_name, match.umpire2_name].filter(Boolean).join(", ")],
  ];
  return (
    <>
      {isLive(match) ? <LiveNow match={match} /> : (
        <>
          <AwardCard match={match} />
          <BestSides sides={bestOf(match).filter((s) => s.rows.length > 0)} />
        </>
      )}
      <SectionTitle title="Match details" />
      <Card style={{ padding: 16, gap: 12 }}>
        {details.filter(([, v]) => v).map(([label, v]) => (
          <View key={label} style={{ flexDirection: "row", gap: 12 }}>
            <T v="small" c="muted" style={{ width: 78 }}>{label}</T>
            <T v="small" style={{ flex: 1 }}>{v}</T>
          </View>
        ))}
      </Card>
      <List>
        {teams.map((t) => <Row key={t.id} title={t.name} note="Team page" onPress={() => go(`/teams/${t.id}`)} />)}
      </List>
    </>
  );
}
