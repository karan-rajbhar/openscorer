import { useIsFocused } from "expo-router";
import { memo } from "react";
import { useWindowDimensions, View, type ViewStyle } from "react-native";
import { Crest } from "@/ui/avatar";
import { Card } from "@/ui/card";
import { Chip } from "@/ui/chip";
import { go } from "@/ui/go";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { displayStatusOf, formatStatus, matchFormatLabel, sidesInBattingOrder } from "~/lib/cricket";
import { useLiveListMatch } from "~/lib/hooks/useMatchQueries";
import { ref, type MatchSide } from "~/lib/match-lines";
import { competitionNameOf, type Match } from "~/lib/match-types";
import { isTwoInningsMatch } from "~/lib/multi-innings";
import { cardNote, cardSaid } from "./card-words";
import { openMatchMenu } from "./match-sheet-store";
import { bpoOf, DOWN, isLive, isQuiet, onTwoLines } from "./match-words";
import { useLineDown } from "./use-line-down";

/** `down`: it is live, but what is shown of it may be old (`useLineDown`). */
export function StatusChip({ match, fixed, down = false }: { match: Match; fixed?: boolean; down?: boolean }) {
  const status = displayStatusOf(match);
  const live = isLive(match);
  if (down) return <Chip label={DOWN} tone="warn" />;
  return <Chip fixed={fixed} label={live ? "Live" : formatStatus(status)} tone={live ? "live" : status === "completed" ? "neutral" : "soft"} />;
}

/** One beside the other; what does not fit goes below, at the right. */
export const BESIDE: ViewStyle = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end" };
/** Wide enough for most: a letter of `strong` is 16 high, and about half as wide. */
const LETTER = 9.6;

/** A side with its score, below its name where they do not fit side by side: names are whole. */
export function SideLine({ side, match, big = false }: { side: MatchSide; match: Match; big?: boolean }) {
  const inn = side.innings;
  const score = inn ? ref(inn, bpoOf(match), side.earlier) : null;
  const quiet = isQuiet(match, side);
  const { fontScale } = useWindowDimensions();
  // Then a side has two scores: smaller ones, and the other side's too.
  const twice = isTwoInningsMatch(match) && match.innings?.some((i) => i.innings_number > 2);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Crest name={side.team.name} short={side.team.short_name} url={side.team.logo_url} size={big ? 40 : 32} />
      <View style={{ ...BESIDE, flex: 1, columnGap: 10 }}>
        <T v="strong" c={quiet ? "muted" : "foreground"} numberOfLines={3} style={{ flexGrow: 1, flexShrink: 1, flexBasis: onTwoLines(side.team.name) * LETTER * Math.min(fontScale, 1.4) }}>{side.team.name}</T>
        {score ? (
          <View style={{ ...BESIDE, flexShrink: 1, alignItems: "baseline" }}>
            <T v="heading" figures c={quiet ? "muted" : "foreground"} style={[{ flexShrink: 1, textAlign: "right" }, big && !twice ? { fontSize: 26, lineHeight: 32 } : { fontSize: 20 }]}>
              {score.earlier ? `${score.earlier} & ` : ""}{score.runs}/{score.wickets}{score.declared ? "d" : ""}
            </T>
            {/* No gap of the row's: with one, a rounding error puts the overs below some scores though there is room. */}
            <T v="small" c="muted" figures style={{ paddingLeft: 6 }}>{score.overs} ov</T>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * A match in a list. A live one follows its score by itself, while its page is in front. Held, it says what else there is.
 * `stage`: on a tournament's own page, in the place of the tournament's name.
 */
export const MatchCard = memo(function MatchCard({ match: stored, stage }: { match: Match; stage?: string | null }) {
  const colors = useColors();
  const front = useIsFocused();
  const match = useLiveListMatch(stored, front);
  const down = useLineDown(match, front);
  const sides = sidesInBattingOrder(match) as MatchSide[];
  const note = cardNote(match, sides);
  const live = match.status === "live";
  const above = [stage === undefined ? competitionNameOf(match) : stage, matchFormatLabel(match)].filter(Boolean).join(" · ");
  return (
    <Card
      onPress={() => go(`/matches/${match.id}`)}
      onHold={() => openMatchMenu(match)}
      holdLabel="Show more for this match"
      label={cardSaid(match, sides, note, down)}
      style={{ padding: 16, gap: 12 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <T v="small" c="muted" numberOfLines={1} style={{ flex: 1 }}>{above || "Match"}</T>
        <StatusChip match={match} down={down} />
      </View>
      {sides.map((side) => <SideLine key={side.team.id} side={side} match={match} />)}
      {note ? (
        <T v="label" numberOfLines={2} style={{ color: live ? colors.danger : colors.mutedText }}>{note}</T>
      ) : null}
    </Card>
  );
});
