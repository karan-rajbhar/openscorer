import { View } from "react-native";
import { useClubFigures } from "@/data/club";
import { Card, Divider } from "@/ui/card";
import { loadState } from "@/ui/load-state";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { grouped } from "./club";

/** Matches, runs, wickets and the best total. Not worth an error of its own: without an answer it is not there. */
export function ClubFigures({ id }: { id: string }) {
  const query = useClubFigures(id);
  const f = query.data;
  if (!f) return loadState(query) === "loading" ? <Bone height={132} round={radius.lg} /> : null;
  const best = f.highestTeamScore;
  const figures = [["Matches", f.totalMatches], ["Runs", f.totalRuns], ["Wickets", f.totalWickets]] as const;
  return (
    <Card>
      <View style={{ flexDirection: "row", gap: 8, padding: 16 }}>
        {figures.map(([label, n]) => (
          <View key={label} accessible accessibilityLabel={`${label}: ${n}`} style={{ flex: 1 }}>
            <T v="heading" figures numberOfLines={1} adjustsFontSizeToFit>{grouped(n)}</T>
            <T v="tiny" c="muted">{label}</T>
          </View>
        ))}
      </View>
      {best ? (
        <>
          <Divider inset={16} />
          <View accessible accessibilityLabel={`Highest total: ${best.runs} for ${best.wickets}${best.teamName ? `, ${best.teamName}` : ""}`} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, paddingVertical: 12 }}>
            <View style={{ flex: 1 }}>
              <T v="small" c="muted">Highest total</T>
              {best.teamName ? <T v="strong" numberOfLines={2}>{best.teamName}</T> : null}
            </View>
            <T v="heading" figures>{best.runs}/{best.wickets}</T>
          </View>
        </>
      ) : null}
    </Card>
  );
}
