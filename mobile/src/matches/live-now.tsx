import { View } from "react-native";
import { OverStrip } from "@/ui/ball";
import { Bat } from "@/ui/bat";
import { Card } from "@/ui/card";
import { Figures } from "@/ui/figures";
import { T } from "@/ui/text";
import { alpha, useColors } from "@/ui/theme";
import { creaseOrder } from "~/lib/crease-order";
import { deliveryLabel } from "~/lib/cricket";
import { useMatchBallLogQuery } from "~/lib/hooks/useMatchQueries";
import type { BallEvent, Match } from "~/lib/match-types";

/** Who is in, who bowls, and the balls of this over. */
export function LiveNow({ match }: { match: Match }) {
  const colors = useColors();
  const log = useMatchBallLogQuery(match.id);
  const inn = match.innings?.find((i) => !i.is_completed) ?? match.innings?.at(-1);
  const balls = ((log.data ?? []) as unknown as BallEvent[]).filter((b) => b.innings_id === inn?.id);
  if (!inn) return null;
  const nameOf = (id: string) => [...(match.team1?.team_players ?? []), ...(match.team2?.team_players ?? [])].find((p) => p.user_id === id)?.user?.full_name ?? "Player";
  const crease = (inn.batting_performances ?? []).filter((b) => b.is_current_batsman);
  const bat = creaseOrder(inn, crease.find((b) => b.is_striker)?.user_id, crease.find((b) => !b.is_striker)?.user_id).flatMap((id) => crease.find((b) => b.user_id === id) ?? []);
  const bowl = (inn.bowling_performances ?? []).find((b) => b.is_current_bowler);
  const last = balls.at(-1)?.over_number;
  const strip = balls.filter((b) => b.over_number === last).map((b) => deliveryLabel(b));
  return (
    <>
      {bat.length > 0 && (
        <Card style={{ padding: 16, gap: 10 }}>
          {bat.map((b) => (
            <View key={b.user_id} accessible accessibilityLabel={`${nameOf(b.user_id)}, ${b.runs_scored} off ${b.balls_faced}${b.is_striker ? ", on strike" : ""}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Bat color={b.is_striker ? colors.link : alpha(colors.mutedText, 0.35)} />
              <T v={b.is_striker ? "strong" : "body"} numberOfLines={1} style={{ flex: 1 }}>{nameOf(b.user_id)}</T>
              <T v="strong" figures>{b.runs_scored} ({b.balls_faced})</T>
            </View>
          ))}
          {bowl && (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <T c="muted" numberOfLines={1} style={{ flex: 1 }}>{nameOf(bowl.user_id)} bowling</T>
              <T v="strong" figures>{bowl.wickets_taken}/{bowl.runs_conceded}</T>
            </View>
          )}
          {strip.length > 0 && <OverStrip balls={strip} perOver={match.balls_per_over ?? 6} />}
        </Card>
      )}
      <Figures rows={[["Fours", (inn.batting_performances ?? []).reduce((n, b) => n + (b.fours ?? 0), 0)], ["Sixes", (inn.batting_performances ?? []).reduce((n, b) => n + (b.sixes ?? 0), 0)], ["Extras", inn.extras_total ?? 0]]} />
    </>
  );
}
