import { useEffect, useRef } from "react";
import { AccessibilityInfo, Platform } from "react-native";

/** Android reads a line by itself when it changes (`accessibilityLiveRegion`); an iPhone has to be told. */
export function useReadOut(text: string | null | undefined) {
  const last = useRef(text);
  useEffect(() => {
    if (last.current === text) return;
    last.current = text;
    if (text && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}
