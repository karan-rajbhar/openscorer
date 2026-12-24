/**
 * `~/lib/haptics` for the app: what is played is in `@/feel/patterns`, and
 * `<FeelPlayer />` (in the root layout) gets the patterns ready. On Android
 * they are only for what the match did; a finger is answered by the phone's
 * own feedback (`@/feel/system`). So is everything on a phone whose motor only
 * knows on and off: our patterns would all be the same buzz there. Off by the
 * same preference.
 */
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { feelOfRuns, type Feel } from "@/feel/patterns";
import { systemFeel } from "@/feel/system";
import { takeTurns } from "@/feel/turns";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";

const { ImpactFeedbackStyle: Impact, NotificationFeedbackType: Notice } = Haptics;

/** An iPhone (or iPad) without a motor for patterns. */
const SIMPLE: Partial<Record<Feel, () => Promise<void>>> = {
  tap: () => Haptics.selectionAsync(),
  tick: () => Haptics.selectionAsync(),
  key: () => Haptics.selectionAsync(),
  scrub: () => Haptics.selectionAsync(),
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
  outbid: () => Haptics.notificationAsync(Notice.Error),
  wanted: () => Haptics.notificationAsync(Notice.Warning),
  won: () => Haptics.notificationAsync(Notice.Success),
  sold: () => Haptics.notificationAsync(Notice.Success),
};

const plain = (feel: Feel): Promise<void> =>
  Platform.OS === "android"
    ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics[systemFeel(feel, Platform.Version)])
    : (SIMPLE[feel] ?? (() => Haptics.impactAsync(Impact.Light)))();

const rich = new Map<Feel, () => void>();

/** `<FeelPlayer />` says how a pattern is played, or that it no longer is. */
export function setPlayer(feel: Feel, play: (() => void) | null): void {
  if (play) rich.set(feel, play);
  else rich.delete(feel);
}

const turns = takeTurns((feel) => {
  if (!usePreferencesStore.getState().hapticFeedback) return;
  const ready = rich.get(feel);
  try {
    if (ready) ready();
    else plain(feel).catch(() => undefined);
  } catch {
    // A phone that cannot is still a phone that scores.
  }
});

let plays = 0;
let lastAt = 0;
export function play(feel: Feel): void {
  plays += 1;
  lastAt = Date.now();
  turns.now(feel);
}

/** Does `what`, and gives it `feel` unless it had one of its own. */
export function felt(feel: Feel | null, what: () => void): void {
  const before = plays;
  what();
  if (feel && plays === before) play(feel);
}

/** With what was just felt, a second feel would be a blur. */
export const playIfQuiet = (feel: Feel): void => {
  if (Date.now() - lastAt > 300) play(feel);
};

/** After the ball's own feel, so that the two are not one long buzz. */
export const playNext = turns.next;

export const hapticRuns = (runs: number): void => play(feelOfRuns(runs));

// The site's names, for its code that runs in the app too.
export const triggerHaptic = (): void => play("tick");
export const hapticBall = (): void => play("one");
export const hapticBoundary = (): void => play("four");
export const hapticWicket = (): void => play("wicket");
export const hapticUndo = (): void => play("undo");
