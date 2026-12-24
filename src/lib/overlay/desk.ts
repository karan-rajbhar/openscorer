/** What a producer chooses from, in the control room and in the app. No web parts here. */

import type { SceneLayout } from "~/lib/overlay-state";

/** What a stream says in a pause. The picture has the words, and the score. */
export const NOTICES = [
  { type: "drinks", label: "Drinks break" },
  { type: "rain_delay", label: "Rain has stopped play" },
  { type: "innings_break", label: "Innings break" },
  { type: "timeout", label: "Time out" },
] as const;

/** Where the score bar sits. */
export const LAYOUTS: Array<{ id: SceneLayout; label: string }> = [
  { id: "bottom", label: "Bottom" },
  { id: "top", label: "Top" },
  { id: "compact", label: "Corner" },
];
