import { Check, MapPin } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { useWindowDimensions, View } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { Button } from "@/ui/button";
import { Row, SwitchRow } from "@/ui/list";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { TOUCH, useColors } from "@/ui/theme";
import { otherScorerChange } from "~/app/matches/[id]/score/other-scorer";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { letGo } from "~/lib/held-ball";
import { useHeldBall } from "~/lib/hooks/useHeldBall";
import { useLiveState } from "~/lib/hooks/useLiveState";
import { getPendingActions } from "~/lib/offline-queue";
import { asksWhere, sayWhere } from "~/lib/shot-question";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";
import { SECTOR_ROWS } from "~/lib/wagon-wheel-utils";

/**
 * Whether to ask where a ball of so many runs off the bat went, as it is set
 * on this phone. Not just after somebody else scored: with a ball of theirs
 * meanwhile, the one held back would be refused.
 */
export function useAsksWhere({ matchId, user }: LoadedScreen): (runs: number) => boolean {
  const mode = usePreferencesStore((p) => (p.wagonWheelPrompt ? p.wagonWheelMode : "off"));
  const { lastChange } = useLiveState(matchId);
  return (runs) => asksWhere(mode, runs) && !otherScorerChange(lastChange, user?.id, Date.now());
}

const AFTER = [["boundaries", "After fours and sixes"], ["all", "After every run"]] as const;

/** In Match tools: whether it is asked, and then after which balls. */
export function useAskRows() {
  const colors = useColors();
  const { wagonWheelPrompt: on, wagonWheelMode: mode, setWagonWheelPrompt, setWagonWheelMode } = usePreferencesStore();
  return [
    // Its mode says "all" while it is off: switched on, it begins with the few.
    <SwitchRow key="ask" testID="ask-where" icon={MapPin} title="Ask where the shot went" note="Shown in the match's stats" on={on} onToggle={() => (on ? setWagonWheelPrompt(false) : setWagonWheelMode("boundaries"))} />,
    ...(on ? AFTER.map(([value, title]) => <Row key={value} testID={`ask-${value}`} title={title} chosen={value === mode} end={value === mode ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => setWagonWheelMode(value)} />) : []),
  ];
}

const GAP = 3;
/** Above the words, and below the field. */
const ROOM = 14;

/**
 * "Where did it go?", over the lower end of the page: the keys stay where they
 * are, and free. The ball counts already and is held back meanwhile
 * (`~/lib/held-ball`): it goes with the answer, or as it is with Skip, with
 * the next ball, after some seconds, and as soon as something is over this.
 */
export function ShotQuestion({ s, covered }: { s: LoadedScreen; covered: boolean }) {
  const { matchId, isOverComplete, setShowSelectBowler } = s;
  const colors = useColors();
  const part = useWindowDimensions().height < 700 ? TOUCH : TOUCH + 8;
  const ball = useHeldBall(matchId);
  useEffect(() => {
    if (ball && covered) letGo(matchId);
  }, [ball, covered, matchId]);
  // An over's last ball: who bowls next is asked once this is out of the way.
  const asked = useRef(ball);
  useEffect(() => {
    const was = asked.current;
    asked.current = ball;
    if (!was || ball || covered || !isOverComplete) return;
    // Not when it was taken back, or something was tapped after it.
    if (getPendingActions(matchId).at(-1)?.queueId === was.queueId) setShowSelectBowler(true);
  }, [ball, covered, isOverComplete, matchId, setShowSelectBowler]);
  if (!ball) return null;
  const { batsmanId, event: { runsScored: runs } } = ball.payload;
  // They may have run, and be at the other end by now.
  const batter = [s.strikerDisplay, s.nonStrikerDisplay].find((b) => b?.id === batsmanId);
  const height = TOUCH + 2 * part + GAP + ROOM;
  return (
    // Moved up by its own height: the page above and the keys below it stay as they were.
    <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOut.duration(140)} style={{ height, marginTop: -height, paddingHorizontal: 12, paddingBottom: 10, justifyContent: "flex-end", borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background }}>
      <View style={{ width: "100%", maxWidth: 616, alignSelf: "center" }}>
        <View style={{ height: TOUCH, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1 }} accessible accessibilityLiveRegion="polite">
            <T v="strong" maxFontSizeMultiplier={1.15} numberOfLines={1}>Where did it go?</T>
            <T v="small" c="muted" maxFontSizeMultiplier={1.15} numberOfLines={1}>{`${runs} ${runs === 1 ? "run" : "runs"}${batter ? ` by ${batter.name}` : ""}`}</T>
          </View>
          <Button look="ghost" size="sm" label="Skip" testID="skip-shot" onPress={() => letGo(matchId)} />
        </View>
        <View style={{ gap: GAP, borderRadius: 32, overflow: "hidden" }}>
          {SECTOR_ROWS.map((row) => (
            <View key={row[0]!.id} style={{ flexDirection: "row", gap: GAP }}>
              {row.map(({ id, label }) => (
                <Press key={id} testID={`shot-${id}`} ink={colors.onSoft} accessibilityLabel={label} onPress={() => sayWhere(matchId, ball.queueId, id)} style={{ flex: 1, height: part, backgroundColor: colors.soft }}>
                  <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 2 }}>
                    {/* Android would cut "Mid-wicket" anywhere but at its hyphen. */}
                    <T v="label" c="onSoft" center maxFontSizeMultiplier={1.15} numberOfLines={2}>{label.replace("-", "-\u200b")}</T>
                  </View>
                </Press>
              ))}
            </View>
          ))}
          <View pointerEvents="none" style={{ position: "absolute", left: "50%", top: "50%", width: 9, height: 38, marginLeft: -4.5, marginTop: -19, borderRadius: 2, borderWidth: 1, borderColor: colors.pitchEdge, backgroundColor: colors.pitch }} />
        </View>
      </View>
    </Animated.View>
  );
}
