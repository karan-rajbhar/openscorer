import { ArrowLeftRight, Undo2 } from "lucide-react-native";
import { memo, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { hapticRuns, play } from "@/bridge/haptics";
import { Button } from "@/ui/button";
import { Press } from "@/ui/press";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { alpha, radius, useColors, type Colors } from "@/ui/theme";
import { armedPrompt, keyCaption, keypadBall, needsRun, type KeypadExtra, type NoBallRunsKind } from "~/lib/keypad";

interface KeypadProps {
  onScore: (runs: number, extra?: KeypadExtra) => void;
  onWicket: (extra: string | null) => void;
  onUndo: () => void;
  /** Without it there are no two ends to swap. */
  onSwapEnds?: () => void;
  disabled: boolean;
  undoDisabled: boolean;
  freeHitsOn: boolean;
  /** Why the keys do not answer, when they do not. */
  waiting: string | null;
}

const EXTRAS = [
  { type: "wide", label: "Wide" },
  { type: "no_ball", label: "No ball" },
  { type: "bye", label: "Bye" },
  { type: "leg_bye", label: "Leg bye" },
];
const NO_BALL_RUNS = [
  { value: "bat", label: "Off the bat" },
  { value: "bye", label: "Byes" },
  { value: "leg_bye", label: "Leg byes" },
] as const;
const MORE = [5, 7, 8];

/** Taller keys on a taller phone: what the score does not need is theirs. */
function useKeyHeights(): { run: number; small: number } {
  const spare = useWindowDimensions().height - 740;
  const between = (low: number, n: number, high: number) => Math.round(Math.min(high, Math.max(low, n)));
  return { run: between(54, 58 + spare / 7, 82), small: between(46, 48 + spare / 14, 60) };
}

/** The keys, under the thumb. A tap shows at once and is saved behind. */
export function Keypad({ onScore, onWicket, onUndo, onSwapEnds, disabled, undoDisabled, freeHitsOn, waiting }: KeypadProps) {
  const colors = useColors();
  const [extra, setExtra] = useState<string | null>(null);
  const [noBallRuns, setNoBallRuns] = useState<NoBallRunsKind>("bat");
  const [more, setMore] = useState(false);
  const heights = useKeyHeights();

  const arm = (type: string | null) => {
    setExtra((now) => (now === type ? null : type));
    setNoBallRuns("bat");
  };
  const run = (runs: number) => {
    if (needsRun(extra) && runs === 0) return;
    hapticRuns(runs);
    const ball = keypadBall(runs, extra, noBallRuns);
    onScore(ball.effectiveRuns, ball.extra);
    arm(null);
  };
  const key = (runs: number, look?: "four" | "six") => {
    const caption = keyCaption(runs, extra, noBallRuns);
    return (
      <Key key={runs} height={heights.run} testID={`run-${runs}`} label={String(runs)} caption={caption} look={look} disabled={disabled || caption === null} onPress={() => run(runs)} spoken={extra ? `${runs}, ${caption}` : `${runs} ${runs === 1 ? "run" : "runs"}`} />
    );
  };
  const prompt = waiting ?? armedPrompt(extra, noBallRuns, freeHitsOn);
  return (
    <View style={{ gap: 7, paddingHorizontal: 12, paddingTop: 10 }}>
      {prompt ? <T v="label" center c={waiting ? "muted" : "onSoft"} accessibilityLiveRegion="polite" numberOfLines={2}>{prompt}</T> : null}
      {extra === "no_ball" && <Segmented label="What the runs were" items={NO_BALL_RUNS} value={noBallRuns} onChange={setNoBallRuns} />}
      <View style={ROW}>{[0, 1, 2, 3].map((r) => key(r))}</View>
      <View style={ROW}>
        {key(4, "four")}
        {key(6, "six")}
        <Key testID="run-more" height={heights.run} label="5+" caption="More" disabled={disabled} onPress={() => { play("key"); setMore(true); }} spoken="Five or more runs" />
        <Key testID="wicket" height={heights.run} label="Out" look="wicket" disabled={disabled} onPress={() => { play("key"); onWicket(extra); arm(null); }} spoken="Wicket" />
      </View>
      <View style={ROW}>
        {EXTRAS.map((e) => (
          <Key key={e.type} height={heights.small} testID={`extra-${e.type}`} label={e.label} small armed={extra === e.type} disabled={disabled} onPress={() => { play(extra === e.type ? "off" : "on"); arm(e.type); }} spoken={e.label} />
        ))}
      </View>
      <View style={ROW}>
        <Press
          testID="undo"
          onPress={() => { play(extra ? "off" : "undo"); if (extra) arm(null); else onUndo(); }}
          disabled={!extra && undoDisabled}
          accessibilityLabel={extra ? "Cancel the extra" : "Undo the last ball"}
          style={{ flex: 1, minHeight: heights.small, borderRadius: radius.md, backgroundColor: colors.muted }}
        >
          <View style={INSIDE}><Undo2 size={18} color={colors.foreground} /><T v="label">{extra ? "Cancel" : "Undo"}</T></View>
        </Press>
        <Press testID="swap-ends" onPress={() => { play("swap"); onSwapEnds?.(); }} disabled={disabled || !onSwapEnds} accessibilityLabel="Swap ends: the other batter faces" style={{ flex: 1, minHeight: heights.small, borderRadius: radius.md, backgroundColor: colors.muted }}>
          <View style={INSIDE}><ArrowLeftRight size={18} color={colors.foreground} /><T v="label">Swap ends</T></View>
        </Press>
      </View>
      <Sheet open={more} onClose={() => setMore(false)} title="How many runs?" note={extra ? (keyCaption(5, extra, noBallRuns) ?? undefined) && "Runs besides the extra" : "All run, or with overthrows"}>
        {MORE.map((r) => (
          <Button key={r} wide look="soft" label={`${r} runs`} testID={`more-${r}`} onPress={() => { setMore(false); run(r); }} />
        ))}
      </Sheet>
    </View>
  );
}

const ROW = { flexDirection: "row", gap: 7 } as const;
const INSIDE = { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 } as const;

const TINT: Record<string, { bg: (c: Colors) => string; fg: keyof Colors }> = {
  plain: { bg: (c) => c.card, fg: "foreground" },
  four: { bg: (c) => alpha(c.four, 0.14), fg: "four" },
  six: { bg: (c) => alpha(c.six, 0.13), fg: "six" },
  wicket: { bg: (c) => c.wicket, fg: "onWicket" },
  armed: { bg: (c) => c.primary, fg: "onPrimary" },
};

const Key = memo(function Key({ label, caption, look = "plain", small = false, armed = false, disabled, onPress, spoken, testID, height }: {
  height: number; label: string; caption?: string | null; look?: string; small?: boolean; armed?: boolean; disabled: boolean; onPress: () => void; spoken: string; testID: string;
}) {
  const colors = useColors();
  const { bg, fg } = TINT[armed ? "armed" : look]!;
  return (
    <Press
      shrink
      ink={colors[fg]}
      testID={testID}
      // The key answers on touch, the ball counts on lifting: a swipe back
      // that starts on a key at the edge must not record one. A quick finger
      // that slides a little off still counts.
      onPress={onPress}
      pressRetentionOffset={14}
      disabled={disabled}
      accessibilityLabel={spoken}
      accessibilityState={{ disabled, selected: armed }}
      style={{ flex: 1, height, borderRadius: radius.md, backgroundColor: bg(colors), borderWidth: look === "plain" && !armed ? 1 : 0, borderColor: colors.border }}
    >
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <T v={small ? "label" : "heading"} c={fg} figures maxFontSizeMultiplier={1.15} numberOfLines={1} style={small ? undefined : { fontSize: 23, lineHeight: 28 }}>{label}</T>
        {caption ? <T v="tiny" c={fg} maxFontSizeMultiplier={1.1} style={{ opacity: 0.75, marginTop: -2 }}>{caption}</T> : null}
      </View>
    </Press>
  );
});
