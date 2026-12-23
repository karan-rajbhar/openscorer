import { HStack, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import { font, foregroundStyle, lineLimit, minimumScaleFactor, monospacedDigit, padding } from "@expo/ui/swift-ui/modifiers";
import { createLiveActivity, type LiveActivity } from "expo-widgets";
import type { LiveScore } from "./score";

/** The score on the lock screen and round the camera (a Live Activity). */
const Activity = createLiveActivity<LiveScore>("LiveScore", (p, env) => {
  "widget";
  // Runs apart from the app: nothing from outside this function is there.
  // Its own dark ground: a lock screen may be black while the phone says "light".
  const ground = { $type: "activityBackgroundTint", color: "#12142C" };
  const ink = foregroundStyle(env.isStale ? "#A6A8BD" : "#FFFFFF");
  const quiet = foregroundStyle("#A6A8BD");
  const accent = foregroundStyle("#C2C3FF");
  const one = [lineLimit(1), minimumScaleFactor(0.7)];
  return {
    banner: (
      <VStack alignment="leading" spacing={4} modifiers={[padding({ all: 16 }), ground]}>
        <Text modifiers={[font({ size: 13 }), quiet, ...one]}>{p.team}</Text>
        <HStack alignment="lastTextBaseline" spacing={6}>
          <Text modifiers={[font({ size: 32, weight: "heavy" }), monospacedDigit(), ink]}>{p.score}</Text>
          <Text modifiers={[font({ size: 15 }), monospacedDigit(), quiet]}>{p.overs}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 14 }), monospacedDigit(), quiet, ...one]}>{p.balls}</Text>
        </HStack>
        <Text modifiers={[font({ size: 15, weight: "semibold" }), accent, ...one]}>{p.line || p.match}</Text>
        <HStack>
          <Text modifiers={[font({ size: 14 }), monospacedDigit(), ink, ...one]}>{p.batters}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 14 }), monospacedDigit(), quiet, ...one]}>{p.bowler}</Text>
        </HStack>
      </VStack>
    ),
    compactLeading: <Text modifiers={[font({ size: 14, weight: "semibold" }), accent, ...one]}>{p.code}</Text>,
    compactTrailing: <Text modifiers={[font({ size: 14, weight: "bold" }), monospacedDigit(), ink]}>{p.score}</Text>,
    minimal: <Text modifiers={[font({ size: 11, weight: "bold" }), monospacedDigit(), ink, ...one]}>{p.score}</Text>,
    expandedLeading: <Text modifiers={[font({ size: 28, weight: "heavy" }), monospacedDigit(), ink, padding({ leading: 6 })]}>{p.score}</Text>,
    expandedTrailing: <Text modifiers={[font({ size: 15 }), monospacedDigit(), quiet, padding({ trailing: 6, top: 8 })]}>{p.overs}</Text>,
    expandedBottom: (
      <HStack modifiers={[padding({ horizontal: 6 })]}>
        <VStack alignment="leading" spacing={4}>
          <Text modifiers={[font({ size: 15, weight: "semibold" }), accent, ...one]}>{p.line || p.match}</Text>
          <Text modifiers={[font({ size: 14 }), monospacedDigit(), ink, ...one]}>{p.batters}</Text>
        </VStack>
        <Spacer />
      </HStack>
    ),
  };
});

/** Not touched for this long, the score is shown as an old one. */
const OLD_AFTER_MS = 15 * 60 * 1000;

let shown: LiveActivity<LiveScore> | null = null;

/** No question to ask first: the phone puts its own under the first one. */
export const mayShow = async () => true;
export const askToShow = async () => true;

export async function show(score: LiveScore, url: string): Promise<void> {
  const old = new Date(Date.now() + OLD_AFTER_MS);
  if (shown) return shown.update(score, old);
  await clear(); // One left from before the app was closed.
  shown = Activity.start(score, url, old);
}

export async function clear(): Promise<void> {
  shown = null;
  await Promise.all(Activity.getInstances().map((a) => a.end("immediate")));
}
