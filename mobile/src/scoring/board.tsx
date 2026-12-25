import { ChevronDown } from "lucide-react-native";
import { useWindowDimensions, View } from "react-native";
import Animated, { FadeInRight, FadeOut } from "react-native-reanimated";
import { toast } from "@/bridge/toast";
import { useMoments } from "@/feel/use-moments";
import { OverStrip } from "@/ui/ball";
import { Bat } from "@/ui/bat";
import { Card } from "@/ui/card";
import { Chip } from "@/ui/chip";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { alpha, font, useColors } from "@/ui/theme";
import { StrikeMark, Swell, Wash } from "./board-motion";
import { standingWords, stillSaving } from "./words";
import { inningsName } from "~/app/matches/[id]/score/screen/innings-name";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { ballBehind } from "~/app/matches/[id]/score/fix-mistake";
import { useSavesOnWay } from "~/app/matches/[id]/score/useSave";
import { formatBowlerOvers, inningsBalls, inningsOvers, oversFromBalls, runRate } from "~/lib/cricket";
import { strikerIsFirst } from "~/lib/crease-order";
import { useCreaseOrder } from "~/lib/hooks/useCreaseOrder";

/** The score, who is in and who bowls: what a scorer is asked all day. */
export function Board({ s }: { s: LoadedScreen }) {
  const { match, currentInnings: inn, battingTeam } = s;
  const moment = useMoments(s);
  const onWay = useSavesOnWay();
  // On a short phone the batters are to be in sight between this and the keys.
  const short = useWindowDimensions().height < 700;
  if (!inn) return null;
  const bpo = match.balls_per_over ?? 6;
  const balls = inningsBalls(inn, bpo);
  const overs = inningsOvers(match, inn.innings_number);
  const correct = (index: number) => {
    const ball = ballBehind(s.lastBalls, s.rawDeliveries, index);
    if (!ball) return;
    if (onWay.includes(ball.id)) {
      toast.info(stillSaving("ball"));
      return;
    }
    s.setEditingDelivery(ball);
    s.setShowEditBallDialog(true);
  };
  const standing = standingWords(match, inn, battingTeam);
  return (
    <Card style={{ padding: short ? 12 : 16, gap: short ? 6 : 12, overflow: "hidden" }}>
      <Wash key={inn.id} runs={inn.total_runs ?? 0} wickets={inn.total_wickets ?? 0} balls={s.lastBalls} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T v="label" c="muted" numberOfLines={1} style={{ flex: 1 }}>
          {battingTeam?.name} · {inningsName(match, inn)}
        </T>
        {moment ? <Animated.View entering={FadeInRight.duration(220)} exiting={FadeOut.duration(180)} style={{ flexShrink: 1 }}><Chip label={moment} tone="good" /></Animated.View> : null}
        {s.isFreeHit && <Chip label="Free hit" tone="warn" />}
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        {/* As wide as there is room: only as wide as its own words, some scores put the overs below for a rounding error. */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 8, flexGrow: 1, flexShrink: 1 }} accessible accessibilityLabel={`${inn.total_runs} for ${inn.total_wickets}, ${oversFromBalls(balls, bpo)} overs`}>
          <Swell on={`${inn.total_runs}/${inn.total_wickets}`}>
            <T figures maxFontSizeMultiplier={1.15} testID="score" style={{ fontFamily: font.extrabold, fontSize: short ? 38 : 46, lineHeight: short ? 42 : 52 }}>
              {inn.total_runs ?? 0}/{inn.total_wickets ?? 0}
            </T>
          </Swell>
          <T v="strong" c="muted" figures maxFontSizeMultiplier={1.15} testID="overs">{oversFromBalls(balls, bpo)}{overs ? `/${overs}` : ""} ov</T>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <T v="tiny" c="muted" maxFontSizeMultiplier={1.15}>Run rate</T>
          <T v="strong" figures maxFontSizeMultiplier={1.15}>{balls ? runRate(inn.total_runs, balls, bpo) : "0.00"}</T>
        </View>
      </View>
      {standing ? <T v="label" c="onSoft">{standing}</T> : null}
      <OverStrip balls={s.lastBalls} perOver={bpo} onBall={s.isScorer ? correct : undefined} />
    </Card>
  );
}

export function Crease({ s }: { s: LoadedScreen }) {
  const colors = useColors();
  const { strikerDisplay, nonStrikerDisplay, bowlerDisplay, isScorer } = s;
  const change = (end: "striker" | "nonStriker") => () => {
    s.setBatsmenFocus(end);
    s.setShowSelectBatsmen(true);
  };
  // Each batter keeps their row while they are in; only the mark moves.
  const seats = useCreaseOrder(s.currentInnings, s.strikerId, s.nonStrikerId, s.rawDeliveries);
  const upper = strikerIsFirst(seats, s.strikerId, s.nonStrikerId);
  const facing = <Person key={upper ? 0 : 1} testID="striker" name={strikerDisplay?.name} missing="Choose the striker" role="striker" figures={strikerDisplay && `${strikerDisplay.runs} (${strikerDisplay.balls})`} note={strikerDisplay && bounds(strikerDisplay)} onPress={isScorer ? change("striker") : undefined} />;
  const other = s.batsAlone
    ? <Person key={1} testID="non-striker" missing="Bats on alone" quiet spoken={isScorer ? `${strikerDisplay?.name ?? "The last batter"} bats on alone. Bring somebody in` : undefined} role="nonStriker" onPress={isScorer ? change("nonStriker") : undefined} />
    : <Person key={upper ? 1 : 0} testID="non-striker" name={nonStrikerDisplay?.name} missing="Choose the other batter" role="nonStriker" figures={nonStrikerDisplay && `${nonStrikerDisplay.runs} (${nonStrikerDisplay.balls})`} note={nonStrikerDisplay && bounds(nonStrikerDisplay)} onPress={isScorer ? change("nonStriker") : undefined} />;
  return (
    <Card style={{ overflow: "hidden" }}>
      <StrikeMark row={strikerDisplay ? (upper ? 0 : 1) : null}>{upper ? [facing, other] : [other, facing]}</StrikeMark>
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <Person
        testID="bowler"
        name={bowlerDisplay?.name}
        missing="Choose the bowler"
        role="bowler"
        figures={bowlerDisplay && `${bowlerDisplay.wickets}/${bowlerDisplay.runs}`}
        note={bowlerDisplay && `${typeof bowlerDisplay.overs === "number" ? formatBowlerOvers({ overs_bowled: bowlerDisplay.overs } as never) : bowlerDisplay.overs} ov`}
        onPress={isScorer ? () => s.setShowSelectBowler(true) : undefined}
      />
    </Card>
  );
}

const bounds = (p: { fours: number; sixes: number }) => [p.fours ? `${p.fours}×4` : null, p.sixes ? `${p.sixes}×6` : null].filter(Boolean).join("  ") || null;

const ROLE = { striker: "On strike", nonStriker: "Not on strike", bowler: "Bowling" } as const;

function Person({ name, missing, quiet = false, spoken, figures, note, role, onPress, testID }: {
  name?: string | null; missing: string; /** Nobody is awaited there. */ quiet?: boolean; spoken?: string; figures?: string | null; note?: string | null; role: keyof typeof ROLE; onPress?: () => void; testID: string;
}) {
  const colors = useColors();
  const facing = role === "striker";
  return (
    <Press testID={testID} onPress={onPress} disabled={!onPress} accessibilityLabel={name ? `${ROLE[role]}: ${name}, ${figures ?? ""}. Change` : (spoken ?? missing)}>
      <View style={{ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16 }}>
        <View style={{ width: 18, alignItems: "center" }}>
          {role === "bowler" ? <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: colors.live }} /> : name ? <Bat color={facing ? colors.link : alpha(colors.mutedText, 0.35)} /> : null}
        </View>
        <T v={facing ? "strong" : "body"} c={name ? "foreground" : quiet ? "muted" : "onSoft"} numberOfLines={1} style={{ flex: 1 }}>{name ?? missing}</T>
        {name && note ? <T v="small" c="muted" figures>{note}</T> : null}
        {name && figures ? <T v="strong" figures style={{ minWidth: 58, textAlign: "right" }}>{figures}</T> : null}
        {onPress ? <ChevronDown size={16} color={colors.mutedText} /> : null}
      </View>
    </Press>
  );
}
