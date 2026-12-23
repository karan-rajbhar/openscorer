import * as Speech from "expo-speech";
import type { SpokenLine } from "~/lib/spoken-ball";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";

/** The site's `lib/speech.ts`, with the phone's own voice. */
export function speak({ text, pitch = 1 }: SpokenLine): void {
  const { voiceAnnouncements, soundVolume } = usePreferencesStore.getState();
  if (!voiceAnnouncements || soundVolume <= 0) return;
  // The ball before it, if still being said: quick scoring stays in step.
  void Speech.stop()
    .catch(() => undefined)
    .then(() => Speech.speak(text, { language: "en-US", rate: 1.1, pitch, volume: soundVolume }))
    // A phone without a voice still scores.
    .catch(() => undefined);
}
