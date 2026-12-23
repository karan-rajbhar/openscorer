import { memo } from "react";
import { View } from "react-native";
import { usePlayed } from "@/data/player";
import { openMatchMenu } from "@/matches/match-sheet-store";
import { Crest } from "@/ui/avatar";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { cardDate, shortDate } from "~/lib/dates";
import { againstOf, dayOf, didAloud, didOf, outcomeOf, outOf, sidesOf, type Played } from "./figures";

export interface OfPlayer { record: Played; teamIds: ReadonlySet<string> }

/** What the record leaves out, read when a line first shows it: `loading` until then. */
export function useOpponent({ record, teamIds }: OfPlayer) {
  const { data: match, isPending: loading } = usePlayed(record.match_id);
  const sides = match ? sidesOf(record, match, teamIds) : null;
  const against = match ? againstOf(match, sides!.other) : null;
  return { match, loading, other: sides?.other ?? null, against, aloud: against?.replace(/^v /, "against "), outcome: match ? outcomeOf(match, sides!.own) : null };
}

export const openCard = (matchId: string) => go(`/matches/${matchId}?tab=scorecard`);

const CREST = 36;

const Badge = ({ other, loading }: Pick<ReturnType<typeof useOpponent>, "other" | "loading">) =>
  loading ? <Bone height={CREST} width={CREST} /> : <Crest name={other?.name ?? "?"} short={other?.short_name} url={other?.logo_url} size={CREST} />;

/** As high as it will be, so that nothing moves when the name comes. */
const Name = ({ text }: { text: string | null }) =>
  text ? <T v="strong" numberOfLines={2}>{text}</T> : (
    <View style={{ justifyContent: "center" }}>
      <T v="strong"> </T>
      <View style={{ position: "absolute", width: "65%" }}><Bone height={12} /></View>
    </View>
  );

const line = { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 9 } as const;

/** What they did, large, and the rest of it below. */
const Did = ({ main, more }: { main: string; more?: string }) => (
  <View style={{ alignItems: "flex-end", maxWidth: "45%" }}>
    <T v="strong" figures numberOfLines={1}>{main}</T>
    {more ? <T v="small" c="muted" figures numberOfLines={2} style={{ textAlign: "right" }}>{more}</T> : null}
  </View>
);

/** One match: against whom, how it went, and what they did in it. */
export const PlayedLine = memo(function PlayedLine(of: OfPlayer) {
  const { record } = of;
  const { match, loading, other, against, aloud, outcome } = useOpponent(of);
  const [main = "–", ...more] = didOf(record);
  const how = outOf(record);
  const label = [aloud ?? "Match", cardDate(record.match_date), didAloud(record), how?.toLowerCase(), outcome?.word].filter(Boolean).join(", ");
  const hold = match ? () => openMatchMenu(match) : undefined;
  return (
    <Press onPress={() => openCard(record.match_id)} onLongPress={hold} accessibilityActions={hold && [{ name: "longpress", label: "Show more for this match" }]} onAccessibilityAction={hold} accessibilityLabel={label}>
      <View style={line}>
        <Badge other={other} loading={loading} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Name text={against ?? (loading ? null : "Match")} />
          <T v="small" c="muted" numberOfLines={2}>
            {outcome ? <><T v="label" c={outcome.tone}>{outcome.word}</T> · </> : null}
            {[dayOf(record.match_date), how].filter(Boolean).join(" · ")}
          </T>
        </View>
        <Did main={main} more={more.join(" · ")} />
      </View>
    </Press>
  );
});

/** A best or a milestone: what it was, where, and the figure. */
export function BestLine({ what, figure, detail, ...of }: OfPlayer & { what: string; figure: string; detail: string }) {
  const { other, loading, against, aloud } = useOpponent(of);
  const date = shortDate(of.record.match_date);
  return (
    <Press onPress={() => openCard(of.record.match_id)} accessibilityLabel={[`${what}: ${figure}`, detail, aloud, date].filter(Boolean).join(", ")}>
      <View style={line}>
        <Badge other={other} loading={loading} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="strong" numberOfLines={2}>{what}</T>
          <T v="small" c="muted" numberOfLines={1}>{[date, against].filter(Boolean).join(" · ")}</T>
        </View>
        <Did main={figure} more={detail} />
      </View>
    </Press>
  );
}
