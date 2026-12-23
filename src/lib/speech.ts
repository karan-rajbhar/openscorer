import type { SpokenLine } from "./spoken-ball";
import { usePreferencesStore } from "./stores/usePreferencesStore";

/**
 * Says `line` aloud when the scorer has that on (the phone app has its own:
 * `mobile/src/bridge/speech.ts`). What there is to say: `./spoken-ball`.
 */
export function speak({ text, pitch = 1 }: SpokenLine): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const { voiceAnnouncements, soundVolume } = usePreferencesStore.getState();
  if (!voiceAnnouncements || soundVolume <= 0) return;
  try {
    // The ball before it, if still being said: quick scoring stays in step.
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = soundVolume;
    utterance.rate = 1.1;
    utterance.pitch = pitch;
    utterance.lang = "en-US";
    window.speechSynthesis.speak(utterance);
  } catch {
    // A browser that will not speak still scores.
  }
}
