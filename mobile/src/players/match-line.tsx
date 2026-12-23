import { Fragment, memo } from "react";
import { View } from "react-native";
import { usePlayed } from "@/data/player";
import { openMatchMenu } from "@/matches/match-sheet-store";
import { Crest } from "@/ui/avatar";
import { go } from "@/ui/go";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { cardDate, shortDate } from "~/lib/dates";
import { againstOf, dayOf, didAloud, didOf, outcomeOf, outOf, sidesOf, type Did, type Played } from "./figures";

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

/** The opponent's crest; its place, until it is known whose it is. */
export function Badge({ other, loading, size = CREST }: Pick<ReturnType<typeof useOpponent>, "other" | "loading"> & { size?: number }) {
  const colors = useColors();
  if (loading) return <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: colors.muted }} />;
  return <Crest name={other?.name ?? "?"} short={other?.short_name} url={other?.logo_url} size={size} />;
}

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
const Feat = ({ main, more }: { main?: Did; more: Did[] }) => (
  <View style={{ alignItems: "flex-end", maxWidth: "45%" }}>
    <T v="strong" c={main?.good ? "success" : "foreground"} figures numberOfLines={1}>{main?.text ?? "–"}</T>
    {more.length > 0 && (
      <T v="small" c="muted" figures numberOfLines={2} style={{ textAlign: "right" }}>
        {more.map(({ text, good }, i) => <Fragment key={text}>{i > 0 && " · "}{good ? <T v="label" c="success">{text}</T> : text}</Fragment>)}
      </T>
    )}
  </View>
);

/** One match: against whom, how it went, and what they did in it. */
export const PlayedLine = memo(function PlayedLine(of: OfPlayer) {
  const { record } = of;
  const { match, loading, other, against, aloud, outcome } = useOpponent(of);
  const [main, ...more] = didOf(record);
  const how = outOf(record);
  const label = [aloud ?? "Match", cardDate(record.match_date), didAloud(record), how?.toLowerCase(), outcome?.word].filter(Boolean).join(", ");
  const hold = match ? () => openMatchMenu(match) : undefined;
  return (
    <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => openCard(record.match_id)} onLongPress={hold} accessibilityActions={hold && [{ name: "longpress", label: "Show more for this match" }]} onAccessibilityAction={hold} accessibilityLabel={label}>
      <View style={line}>
        <Badge other={other} loading={loading} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Name text={against ?? (loading ? null : "Match")} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {loading ? <Bone height={12} width={28} /> : outcome ? <T v="label" c={outcome.tone}>{outcome.word}</T> : null}
            <T v="small" c="muted" numberOfLines={2} style={{ flexShrink: 1 }}>{[dayOf(record.match_date), how].filter(Boolean).join(" · ")}</T>
          </View>
        </View>
        <Feat main={main} more={more} />
      </View>
    </Press>
  );
});

/** A best or a milestone: what it was, where, and the figure. */
export function BestLine({ what, figure, detail, ...of }: OfPlayer & { what: string; figure: string; detail: string }) {
  const { other, loading, against, aloud } = useOpponent(of);
  const date = shortDate(of.record.match_date);
  return (
    <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => openCard(of.record.match_id)} accessibilityLabel={[`${what}: ${figure}`, detail, aloud, date].filter(Boolean).join(", ")}>
      <View style={line}>
        <Badge other={other} loading={loading} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="strong" numberOfLines={2}>{what}</T>
          <T v="small" c="muted" numberOfLines={1}>{[date, against].filter(Boolean).join(" · ")}</T>
        </View>
        <Feat main={{ text: figure, good: false }} more={[{ text: detail, good: false }]} />
      </View>
    </Press>
  );
}
