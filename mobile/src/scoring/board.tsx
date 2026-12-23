import { ChevronDown, Zap } from "lucide-react-native";
import { View } from "react-native";
import Animated, { FadeInRight, FadeOut } from "react-native-reanimated";
import { useMoments } from "@/feel/use-moments";
import { OverStrip } from "@/ui/ball";
import { Card } from "@/ui/card";
import { Chip } from "@/ui/chip";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { font, radius, useColors } from "@/ui/theme";
import { Swell, Wash } from "./board-motion";
import { inningsName } from "~/app/matches/[id]/score/screen/innings-name";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { chaseLine, formatBowlerOvers, inningsBalls, inningsOvers, oversFromBalls, runRate } from "~/lib/cricket";

/** The score, who is in and who bowls: what a scorer is asked all day. */
export function Board({ s }: { s: LoadedScreen }) {
  const colors = useColors();
  const { match, currentInnings: inn, battingTeam } = s;
  const moment = useMoments(s);
  if (!inn) return null;
  const bpo = match.balls_per_over ?? 6;
  const balls = inningsBalls(inn, bpo);
  const overs = inningsOvers(match, inn.innings_number);
  const chase = inn.target_runs ? chaseLine(match, inn, battingTeam?.short_name || battingTeam?.name || "They", bpo) : null;
  return (
    <View style={{ backgroundColor: colors.board, borderRadius: radius.lg, padding: 16, gap: 12, overflow: "hidden" }}>
      <Wash key={inn.id} runs={inn.total_runs ?? 0} wickets={inn.total_wickets ?? 0} balls={s.lastBalls} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T v="label" c="boardMuted" numberOfLines={1} style={{ flex: 1 }}>
          {battingTeam?.name} · {inningsName(match, inn)}
        </T>
        {moment ? <Animated.View entering={FadeInRight.duration(220)} exiting={FadeOut.duration(180)} accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}><Chip label={moment} tone="good" /></Animated.View> : null}
        {s.isFreeHit && <Chip label="Free hit" tone="warn" />}
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, flexShrink: 1 }} accessible accessibilityLabel={`${inn.total_runs} for ${inn.total_wickets}, ${oversFromBalls(balls, bpo)} overs`}>
          <Swell on={`${inn.total_runs}/${inn.total_wickets}`}>
            <T figures maxFontSizeMultiplier={1.15} testID="score" style={{ fontFamily: font.extrabold, fontSize: 46, lineHeight: 52 }}>
              {inn.total_runs ?? 0}/{inn.total_wickets ?? 0}
            </T>
          </Swell>
          <T v="strong" c="boardMuted" figures testID="overs">{oversFromBalls(balls, bpo)}{overs ? `/${overs}` : ""} ov</T>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <T v="tiny" c="boardMuted">Run rate</T>
          <T v="strong" figures>{balls ? runRate(inn.total_runs, balls, bpo) : "0.00"}</T>
        </View>
      </View>
      {chase ? <T v="label" c="onSoft">{chase}</T> : null}
      <OverStrip balls={s.lastBalls} perOver={bpo} />
    </View>
  );
}

export function Crease({ s }: { s: LoadedScreen }) {
  const colors = useColors();
  const { strikerDisplay, nonStrikerDisplay, bowlerDisplay, isScorer } = s;
  const change = (end: "striker" | "nonStriker") => () => {
    s.setBatsmenFocus(end);
    s.setShowSelectBatsmen(true);
  };
  return (
    <Card style={{ overflow: "hidden" }}>
      <Person testID="striker" name={strikerDisplay?.name} missing="Choose the striker" facing figures={strikerDisplay && `${strikerDisplay.runs} (${strikerDisplay.balls})`} note={strikerDisplay && bounds(strikerDisplay)} onPress={isScorer ? change("striker") : undefined} />
      <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} />
      <Person testID="non-striker" name={nonStrikerDisplay?.name} missing="Choose the other batter" figures={nonStrikerDisplay && `${nonStrikerDisplay.runs} (${nonStrikerDisplay.balls})`} note={nonStrikerDisplay && bounds(nonStrikerDisplay)} onPress={isScorer ? change("nonStriker") : undefined} />
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <Person
        testID="bowler"
        name={bowlerDisplay?.name}
        missing="Choose the bowler"
        bowling
        figures={bowlerDisplay && `${bowlerDisplay.wickets}/${bowlerDisplay.runs}`}
        note={bowlerDisplay && `${typeof bowlerDisplay.overs === "number" ? formatBowlerOvers({ overs_bowled: bowlerDisplay.overs } as never) : bowlerDisplay.overs} ov`}
        onPress={isScorer ? () => s.setShowSelectBowler(true) : undefined}
      />
    </Card>
  );
}

const bounds = (p: { fours: number; sixes: number }) => [p.fours ? `${p.fours}×4` : null, p.sixes ? `${p.sixes}×6` : null].filter(Boolean).join("  ") || null;

function Person({ name, missing, figures, note, facing = false, bowling = false, onPress, testID }: {
  name?: string | null; missing: string; figures?: string | null; note?: string | null; facing?: boolean; bowling?: boolean; onPress?: () => void; testID: string;
}) {
  const colors = useColors();
  return (
    <Press testID={testID} onPress={onPress} disabled={!onPress} accessibilityLabel={name ? `${bowling ? "Bowling" : facing ? "On strike" : "Not on strike"}: ${name}, ${figures ?? ""}. Change` : missing}>
      <View style={{ minHeight: 50, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 }}>
        <View style={{ width: 18, alignItems: "center" }}>
          {facing && name ? <Zap size={16} color={colors.brand} fill={colors.brand} /> : bowling ? <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: colors.live }} /> : null}
        </View>
        <T v={facing ? "strong" : "body"} c={name ? "foreground" : "onSoft"} numberOfLines={1} style={{ flex: 1 }}>{name ?? missing}</T>
        {name && note ? <T v="small" c="muted" figures>{note}</T> : null}
        {name && figures ? <T v="strong" figures style={{ minWidth: 58, textAlign: "right" }}>{figures}</T> : null}
        {onPress ? <ChevronDown size={16} color={colors.mutedText} /> : null}
      </View>
    </Press>
  );
}
