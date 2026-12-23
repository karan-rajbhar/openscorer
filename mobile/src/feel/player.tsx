import { useEffect } from "react";
import { Platform } from "react-native";
import { HapticSupport, Settings, usePatternComposer } from "react-native-pulsar";
import { setPlayer } from "@/bridge/haptics";
import { forAndroid, PATTERNS, RESULT_FEELS, type Feel, type Pattern } from "./patterns";

const ANDROID = Platform.OS === "android";
/** On Android the rest is the phone's own (`./system`). */
const FEELS: readonly Feel[] = ANDROID ? RESULT_FEELS : (Object.keys(PATTERNS) as Feel[]);
const own = (pattern: Pattern) => (ANDROID ? forAndroid(pattern) : pattern);
const HERE = Object.fromEntries(FEELS.map((f) => [f, own(PATTERNS[f])])) as Record<Feel, Pattern>;

/** Strength can be told apart: from "standard" up. */
export function isRich(): boolean {
  try {
    return Settings.getHapticsSupportLevel() >= HapticSupport.STANDARD_SUPPORT;
  } catch {
    return false;
  }
}

/** Gets the patterns ready, so that a ball is felt at once. Draws nothing. */
export function FeelPlayer() {
  return isRich() ? FEELS.map((feel) => <Ready key={feel} feel={feel} />) : null;
}

function Ready({ feel }: { feel: Feel }) {
  const { play } = usePatternComposer(HERE[feel]);
  useEffect(() => {
    setPlayer(feel, play);
    return () => setPlayer(feel, null);
  }, [feel, play]);
  return null;
}
