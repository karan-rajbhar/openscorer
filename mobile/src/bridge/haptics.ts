/**
 * `~/lib/haptics` for the app: what is played is in `@/feel/patterns`, and
 * `<FeelPlayer />` (in the root layout) gets the patterns ready. A phone whose
 * motor only knows on and off gets its maker's own feedback instead: our
 * patterns would all be the same buzz there. Off by the same preference.
 */
import * as Haptics from "expo-haptics";
import { feelOfRuns, lengthOf, type Feel } from "@/feel/patterns";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";

const { ImpactFeedbackStyle: Impact, NotificationFeedbackType: Notice } = Haptics;

const SIMPLE: Partial<Record<Feel, () => Promise<void>>> = {
  tick: () => Haptics.selectionAsync(),
  on: () => Haptics.selectionAsync(),
  off: () => Haptics.selectionAsync(),
  undo: () => Haptics.impactAsync(Impact.Medium),
  four: () => Haptics.notificationAsync(Notice.Success),
  six: () => Haptics.notificationAsync(Notice.Success),
  fifty: () => Haptics.notificationAsync(Notice.Success),
  hundred: () => Haptics.notificationAsync(Notice.Success),
  result: () => Haptics.notificationAsync(Notice.Success),
  wicket: () => Haptics.notificationAsync(Notice.Error),
  refused: () => Haptics.notificationAsync(Notice.Warning),
};

const rich = new Map<Feel, () => void>();

/** `<FeelPlayer />` says how a pattern is played, or that it no longer is. */
export function setPlayer(feel: Feel, play: (() => void) | null): void {
  if (play) rich.set(feel, play);
  else rich.delete(feel);
}

/** When what is being played is over. */
let busyUntil = 0;

export function play(feel: Feel): void {
  if (!usePreferencesStore.getState().hapticFeedback) return;
  busyUntil = Date.now() + lengthOf(feel);
  const ready = rich.get(feel);
  try {
    if (ready) ready();
    else (SIMPLE[feel] ?? (() => Haptics.impactAsync(Impact.Light)))().catch(() => undefined);
  } catch {
    // A phone that cannot is still a phone that scores.
  }
}

/** After the ball's own feel, so that the two are not one long buzz. */
export function playNext(feel: Feel): () => void {
  const timer = setTimeout(() => play(feel), Math.max(0, busyUntil - Date.now()) + 160);
  return () => clearTimeout(timer);
}

export const hapticRuns = (runs: number): void => play(feelOfRuns(runs));

// The site's names, for its code that runs in the app too.
export const triggerHaptic = (): void => play("tick");
export const hapticBall = (): void => play("one");
export const hapticBoundary = (): void => play("four");
export const hapticWicket = (): void => play("wicket");
export const hapticUndo = (): void => play("undo");
