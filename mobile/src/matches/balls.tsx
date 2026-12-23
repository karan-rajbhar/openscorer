import { useMemo } from "react";
import { ActivityIndicator, View } from "react-native";
import { LabelBall } from "@/ui/ball";
import { Card } from "@/ui/card";
import { CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { deliveryLabel } from "~/lib/cricket";
import { useMatchBallLogQuery } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";

interface Ball { id: string; innings_id?: string | null; over_number?: number; runs_scored?: number | null; extras?: number | null; bowler_id?: string | null }

/** Every over, the latest on top. */
export function Balls({ match }: { match: Match }) {
  const log = useMatchBallLogQuery(match.id);
  const names = useMemo(
    () => new Map([...(match.team1?.team_players ?? []), ...(match.team2?.team_players ?? [])].map((p) => [p.user_id, p.user?.full_name ?? ""])),
    [match.team1, match.team2],
  );
  const overs = useMemo(() => {
    const by = new Map<string, { innings: string; over: number; balls: Ball[] }>();
    for (const b of (log.data ?? []) as unknown as Ball[]) {
      const key = `${b.innings_id}:${b.over_number}`;
      const o = by.get(key) ?? { innings: b.innings_id ?? "", over: b.over_number ?? 0, balls: [] };
      o.balls.push(b);
      by.set(key, o);
    }
    return [...by.values()].reverse();
  }, [log.data]);
  if (log.isLoading) return <ActivityIndicator style={{ marginTop: 32 }} />;
  if (log.error && !log.data) return <CouldNotLoad what="balls" error={log.error} onRetry={() => void log.refetch()} />;
  if (!overs.length) return <T c="muted" center>This match was not scored ball by ball.</T>;
  const teamOf = (inningsId: string) => {
    const inn = match.innings?.find((i) => i.id === inningsId);
    return inn?.team_id === match.team2_id ? match.team2?.name : match.team1?.name;
  };
  return (
    <View style={{ gap: 12 }}>
      {overs.map((o, i) => (
        <View key={`${o.innings}${o.over}`} style={{ gap: 12 }}>
          {o.innings !== overs[i - 1]?.innings && <T v="heading" accessibilityRole="header">{teamOf(o.innings)}</T>}
          <Card style={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <T v="label">Over {o.over + 1}</T>
              <T v="small" c="muted" numberOfLines={1} style={{ flex: 1 }}>{names.get(o.balls[0]?.bowler_id ?? "") ?? ""}</T>
              <T v="label" figures>{o.balls.reduce((n, b) => n + (b.runs_scored ?? 0) + (b.extras ?? 0), 0)} runs</T>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
              {o.balls.map((b) => <LabelBall key={b.id} label={deliveryLabel(b as never)} />)}
            </View>
          </Card>
        </View>
      ))}
    </View>
  );
}
