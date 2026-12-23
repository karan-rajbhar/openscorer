import { useEffect, useRef } from "react";
import { speak } from "~/lib/speech";
import { spokenBall, whatToSay, type Heard } from "~/lib/spoken-ball";
import type { DeliveryToEdit } from "../ball-correction";

/** Says each ball as it comes on screen, and an undo (`~/lib/spoken-ball`). */
export function useSpokenBalls(shown: {
  innings: string | null | undefined;
  balls: readonly DeliveryToEdit[];
  undo: unknown;
  freeHits: boolean;
  batters: ReadonlyArray<{ user_id: string; user?: { full_name?: string | null } | null }>;
}): void {
  const heard = useRef<Heard | null>(null);
  const { innings, balls, undo, freeHits, batters } = shown;
  useEffect(() => {
    if (!innings) return;
    const next = whatToSay(heard.current, { innings, balls, undo });
    heard.current = next.heard;
    if (!next.say) return;
    if (next.say === "undone") return speak({ text: "Last ball undone." });
    const out = next.say.dismissed_player_id ?? next.say.batsman_id;
    const who = batters.find((p) => p.user_id === out)?.user?.full_name;
    speak(spokenBall(next.say, { who, freeHits }));
  }, [innings, balls, undo, freeHits, batters]);
}
