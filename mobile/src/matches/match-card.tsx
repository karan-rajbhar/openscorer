import { memo } from "react";
import { View } from "react-native";
import { Crest } from "@/ui/avatar";
import { Card } from "@/ui/card";
import { Chip } from "@/ui/chip";
import { go } from "@/ui/go";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { displayStatusOf, formatMatchResult, formatStatus, matchFormatLabel, sidesInBattingOrder } from "~/lib/cricket";
import { cardDate, isLateFixture, timeOfDay } from "~/lib/dates";
import { useLiveListMatch } from "~/lib/hooks/useMatchQueries";
import { liveLine, ref, type MatchSide } from "~/lib/match-lines";
import { competitionNameOf, type Match } from "~/lib/match-types";

const bpoOf = (m: Match) => (m.balls_per_over && m.balls_per_over > 0 ? m.balls_per_over : 6);

/** The sentence under the scores: the chase, the result, or when it starts. */
export function matchNote(match: Match, sides: MatchSide[]): string | null {
  const status = displayStatusOf(match);
  if (status === "scheduled") {
    if (!match.scheduled_at) return "Time not set";
    if (isLateFixture(match)) return "Not started yet";
    return `${cardDate(match.scheduled_at)}, ${timeOfDay(match.scheduled_at)}`;
  }
  if (match.status === "live" || match.status === "innings_break") {
    const batting = sides.find((s) => s.innings && !s.innings.is_completed) ?? sides.at(-1);
    return batting ? liveLine(match, batting, bpoOf(match)) : null;
  }
  return formatMatchResult(match);
}

export function StatusChip({ match }: { match: Match }) {
  const status = displayStatusOf(match);
  const live = match.status === "live" || match.status === "innings_break";
  return <Chip label={live ? "Live" : formatStatus(status)} tone={live ? "live" : status === "completed" ? "neutral" : "soft"} />;
}

export function SideLine({ side, match, big = false }: { side: MatchSide; match: Match; big?: boolean }) {
  const inn = side.innings;
  const score = inn ? ref(inn, bpoOf(match), side.earlier) : null;
  const live = match.status === "live" || match.status === "innings_break";
  // Quiet: the side not batting, or the one that lost.
  const quiet = live ? !inn || inn.is_completed : Boolean(match.winning_team_id) && match.winning_team_id !== side.team.id;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Crest name={side.team.name} short={side.team.short_name} url={side.team.logo_url} size={big ? 40 : 32} />
      <T v="strong" c={quiet ? "muted" : "foreground"} numberOfLines={1} style={{ flex: 1 }}>{side.team.name}</T>
      {score ? (
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
          <T v="heading" figures c={quiet ? "muted" : "foreground"} style={big ? { fontSize: 26, lineHeight: 32 } : { fontSize: 20 }}>
            {score.earlier ? `${score.earlier} & ` : ""}{score.runs}/{score.wickets}{score.declared ? "d" : ""}
          </T>
          <T v="small" c="muted" figures>{score.overs} ov</T>
        </View>
      ) : null}
    </View>
  );
}

/** A match in a list. A live one follows its score by itself. */
export const MatchCard = memo(function MatchCard({ match: stored }: { match: Match }) {
  const colors = useColors();
  const match = useLiveListMatch(stored);
  const sides = sidesInBattingOrder(match) as MatchSide[];
  const note = matchNote(match, sides);
  const live = match.status === "live";
  const above = [competitionNameOf(match), matchFormatLabel(match)].filter(Boolean).join(" · ");
  return (
    <Card
      onPress={() => go(`/matches/${match.id}`)}
      label={`${sides[0]?.team.name} against ${sides[1]?.team.name}. ${note ?? ""}`}
      style={{ padding: 16, gap: 12 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <T v="small" c="muted" numberOfLines={1} style={{ flex: 1 }}>{above || "Match"}</T>
        <StatusChip match={match} />
      </View>
      {sides.map((side) => <SideLine key={side.team.id} side={side} match={match} />)}
      {note ? (
        <T v="label" numberOfLines={2} style={{ color: live ? colors.danger : colors.mutedText }}>{note}</T>
      ) : null}
    </Card>
  );
});
