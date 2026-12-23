import { View } from "react-native";
import { Card } from "@/ui/card";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { alpha, useColors } from "@/ui/theme";
import { cardDate } from "~/lib/dates";
import { formOf, type Career, type Played } from "./figures";
import { Badge, openCard, useOpponent, type OfPlayer } from "./match-line";

const TALL = 72;
/** A run of low scores looks low: no bar fills the height below this. */
const TOP_AT_LEAST = 30;

/** The latest innings as bars, the last one on the right, and the latest spells below. A few are no wider than many. */
export function Form({ career, records, teamIds }: { career: Career; records: ReadonlyMap<string, Played>; teamIds: ReadonlySet<string> }) {
  const { bat, bowl } = formOf(career);
  if (bat.length + bowl.length === 0) return null;
  const top = Math.max(TOP_AT_LEAST, ...bat.map((b) => parseInt(b.figure, 10)));
  const says = [Math.max(bat.length, bowl.length) > 1 && "Latest on the right.", bat.some((b) => b.figure.endsWith("*")) && "* is not out."].filter(Boolean).join(" ");
  const of = (matchId: string) => ({ record: records.get(matchId)!, teamIds });
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      {bat.length > 0 && (
        <>
          <T v="strong">{bat.length > 1 ? `Last ${bat.length} innings` : "Last innings"}</T>
          <View style={{ flexDirection: "row", gap: 3 }}>
            {bat.map((b, i) => <Bar key={`${b.matchId}${i}`} {...of(b.matchId)} figure={b.figure} detail={b.detail} share={parseInt(b.figure, 10) / top} notable={b.notable} />)}
          </View>
        </>
      )}
      {bowl.length > 0 && (
        <>
          <T v="strong">Latest bowling</T>
          <View style={{ flexDirection: "row", gap: 3 }}>
            {bowl.map((b, i) => (
              <Press key={`${b.matchId}${i}`} unstable_pressDelay={SCROLL_DELAY} onPress={() => openCard(b.matchId)} accessibilityLabel={`${b.figure.replace("/", " for ")} in ${b.detail}${b.playedAt ? `, ${cardDate(b.playedAt)}` : ""}`} style={{ flex: 1, maxWidth: "20%", minHeight: 48, justifyContent: "center", borderRadius: 8 }}>
                <T v="strong" figures center numberOfLines={1} adjustsFontSizeToFit c={b.notable ? "success" : "foreground"}>{b.figure}</T>
                <T v="tiny" c="muted" figures center numberOfLines={1} adjustsFontSizeToFit>{b.detail.replace("overs", "ov")}</T>
              </Press>
            ))}
          </View>
        </>
      )}
      {says ? <T v="tiny" c="muted">{says}</T> : null}
    </Card>
  );
}

function Bar({ figure, detail, share, notable, ...player }: OfPlayer & { figure: string; detail: string; share: number; notable: boolean }) {
  const colors = useColors();
  const { other, aloud, loading } = useOpponent(player);
  const label = [figure.replace("*", " not out"), `off ${detail}`, aloud, cardDate(player.record.match_date)].filter(Boolean).join(", ");
  return (
    <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => openCard(player.record.match_id)} accessibilityLabel={label} style={{ flex: 1, maxWidth: "16%", alignItems: "center", gap: 4, borderRadius: 8, paddingBottom: 2 }}>
      <View style={{ height: TALL + 20, alignSelf: "stretch", justifyContent: "flex-end", gap: 3 }}>
        <T v="tiny" figures center numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>{figure}</T>
        <View style={{ height: Math.max(3, share * TALL), marginHorizontal: 3, borderRadius: 4, backgroundColor: notable ? colors.brand : alpha(colors.brand, 0.4) }} />
      </View>
      <Badge other={other} loading={loading} size={20} />
    </Press>
  );
}
