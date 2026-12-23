import { useEffect } from "react";
import { HapticSupport, Settings, usePatternComposer } from "react-native-pulsar";
import { setPlayer } from "@/bridge/haptics";
import { PATTERNS, type Feel } from "./patterns";

const FEELS = Object.keys(PATTERNS) as Feel[];

/** Strength can be told apart: from "standard" up. */
function isRich(): boolean {
  try {
    return Settings.getHapticsSupportLevel() >= HapticSupport.STANDARD_SUPPORT;
  } catch {
    return false;
  }
}

/** Gets every pattern ready, so that a ball is felt at once. Draws nothing. */
export function FeelPlayer() {
  return isRich() ? FEELS.map((feel) => <Ready key={feel} feel={feel} />) : null;
}

function Ready({ feel }: { feel: Feel }) {
  const { play } = usePatternComposer(PATTERNS[feel]);
  useEffect(() => {
    setPlayer(feel, play);
    return () => setPlayer(feel, null);
  }, [feel, play]);
  return null;
}
