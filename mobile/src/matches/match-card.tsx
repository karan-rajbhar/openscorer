import { useIsFocused } from "expo-router";
import { memo } from "react";
import { useWindowDimensions, View } from "react-native";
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
import { cardNote, cardSaid } from "./card-words";
import { openMatchMenu } from "./match-sheet-store";
import { bpoOf, DOWN, isLive, isQuiet } from "./match-words";
import { useLineDown } from "./use-line-down";

/** `down`: it is live, but what is shown of it may be old (`useLineDown`). */
export function StatusChip({ match, fixed, down = false }: { match: Match; fixed?: boolean; down?: boolean }) {
  const status = displayStatusOf(match);
  const live = isLive(match);
  if (down) return <Chip label={DOWN} tone="warn" />;
  return <Chip fixed={fixed} label={live ? "Live" : formatStatus(status)} tone={live ? "live" : status === "completed" ? "neutral" : "soft"} />;
}

export function SideLine({ side, match, big = false }: { side: MatchSide; match: Match; big?: boolean }) {
  const inn = side.innings;
  const score = inn ? ref(inn, bpoOf(match), side.earlier) : null;
  const quiet = isQuiet(match, side);
  // On a narrow phone or in large letters the overs go below: the name needs the room.
  const { width, fontScale } = useWindowDimensions();
  const below = width / fontScale < 330;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Crest name={side.team.name} short={side.team.short_name} url={side.team.logo_url} size={big ? 40 : 32} />
      <T v="strong" c={quiet ? "muted" : "foreground"} numberOfLines={2} style={{ flex: 1 }}>{side.team.name}</T>
      {score ? (
        <View style={below ? { alignItems: "flex-end" } : { flexDirection: "row", alignItems: "baseline", gap: 6 }}>
          <T v="heading" figures c={quiet ? "muted" : "foreground"} style={big ? { fontSize: 26, lineHeight: 32 } : { fontSize: 20 }}>
            {score.earlier ? `${score.earlier} & ` : ""}{score.runs}/{score.wickets}{score.declared ? "d" : ""}
          </T>
          <T v="small" c="muted" figures>{score.overs} ov</T>
        </View>
      ) : null}
    </View>
  );
}

/** A match in a list. A live one follows its score by itself, while its page is in front. Held, it says what else there is. */
export const MatchCard = memo(function MatchCard({ match: stored }: { match: Match }) {
  const colors = useColors();
  const front = useIsFocused();
  const match = useLiveListMatch(stored, front);
  const down = useLineDown(match, front);
  const sides = sidesInBattingOrder(match) as MatchSide[];
  const note = cardNote(match, sides);
  const live = match.status === "live";
  const above = [competitionNameOf(match), matchFormatLabel(match)].filter(Boolean).join(" · ");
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
