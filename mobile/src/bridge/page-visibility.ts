/** `~/lib/page-visibility` for the app: hidden is in the background. */
import { AppState } from "react-native";
import { addListener, removeListener } from "./signals";

export function isPageHidden(): boolean {
  return AppState.currentState === "background";
}

export function onPageVisibility(listener: () => void): () => void {
  addListener("visibilitychange", listener);
  return () => removeListener("visibilitychange", listener);
}
