/**
 * `~/lib/haptics` with the phone's own feedback: told apart without looking,
 * as a scorer keeps their eyes on the game. Off by the same preference.
 */
import * as Haptics from "expo-haptics";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";

const { ImpactFeedbackStyle: Impact, NotificationFeedbackType: Notice } = Haptics;

function feel(work: () => Promise<unknown>): void {
  if (!usePreferencesStore.getState().hapticFeedback) return;
  work().catch(() => undefined);
}

export const triggerHaptic = (): void => feel(() => Haptics.selectionAsync());
/** A run, a dot, an extra. */
export const hapticBall = (): void => feel(() => Haptics.impactAsync(Impact.Light));
/** A four or a six. */
export const hapticBoundary = (): void => feel(() => Haptics.notificationAsync(Notice.Success));
export const hapticWicket = (): void => feel(() => Haptics.notificationAsync(Notice.Error));
export const hapticUndo = (): void => feel(() => Haptics.impactAsync(Impact.Medium));
/** Something was refused. */
export const hapticWarning = (): void => feel(() => Haptics.notificationAsync(Notice.Warning));
