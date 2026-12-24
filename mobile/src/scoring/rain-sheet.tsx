import { useState } from "react";
import { toast } from "@/bridge/toast";
import { oversSaid } from "@/matches/match-words";
import { sendBallsFirst } from "@/sending/background";
import { Button } from "@/ui/button";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { callServer } from "~/app/matches/[id]/score/screen/call-server";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { useSave } from "~/app/matches/[id]/score/useSave";
import { endMatchByPar, updateDlsTarget } from "~/app/matches/mutations";
import { ASK_END, parWords, type ParWords } from "~/lib/end-by-par";
import { afterRain, endAfterRain, rainOf } from "./rain";
import { RainView } from "./rain-view";
import { chaseOf } from "./settings";
import { NO_SIGNAL } from "./words";

/** What was said of the rain before this sheet: overs typed for the chase, and that nobody plays on. */
export interface Stopped { overs?: string; over?: boolean }

/** Rain stopped the chase: it goes on with fewer overs and a new target, or the match ends by the par score. */
export function RainSheet({ s, overs = "", over = false, onClose }: Stopped & { s: LoadedScreen; onClose: () => void }) {
  const { match } = s;
  const chase = chaseOf(match);
  const [rain, setRain] = useState(() => rainOf(match, overs));
  const [ends, setEnds] = useState(over);
  /** What it was when they were asked. The server says no if it is another by now. */
  const [asked, setAsked] = useState<ParWords | null>(null);
  const { saving, save } = useSave(`target:${s.matchId}`, onClose);
  const now = afterRain(match, rain);
  const set = async () => {
    const { error } = await callServer(() => updateDlsTarget(s.matchId, chase?.id ?? "", now?.target ?? 0, now?.overs ?? 0));
    if (error) toast.error(error);
    else {
      toast.success("Target updated");
      void s.syncFromDb();
    }
    return !error;
  };
  const end = async ({ par, basis }: ParWords) => {
    const why = await endAfterRain({ sendBalls: () => sendBallsFirst(s.matchId), end: () => endMatchByPar(s.matchId, par, basis), read: s.syncFromDb });
    if (why) {
      toast.error(why);
      setAsked(null);
    }
    return !why;
  };
  const button = (id: string, label: string, onPress: () => void, ready = true) => <Button testID={id} wide label={s.isOffline ? NO_SIGNAL : label} busy={saving} disabled={s.isOffline || !ready} onPress={onPress} />;
  if (asked) {
    return (
      <Sheet
        open onClose={onClose} onBack={() => setAsked(null)} title={ASK_END.title}
        footer={<>{button("end-it", ASK_END.yes, () => save(() => end(asked)))}<Button wide look="outline" label="Not now" disabled={saving} onPress={() => setAsked(null)} /></>}
      >
        <T v="title" figures center>{asked.result}</T>
        <T c="muted" center>{ASK_END.note}</T>
      </Sheet>
    );
  }
  const begun = (chase?.total_balls ?? 0) > 0;
  const words = parWords(match);
  const footer = !begun || !ends ? button("set-rain-target", now ? `Set ${now.target} in ${oversSaid(String(now.overs))}` : "Fill in the first innings", () => save(set), now !== null)
    : words ? button("end-by-par", words.yes, () => setAsked(words))
      : <Button testID="by-hand" wide label="Change the target" onPress={() => { onClose(); s.setShowReviseTargetDialog(true); }} />;
  return (
    <Sheet open onClose={onClose} title="Rain stopped play" footer={footer}>
      {/* Not a ball of the chase bowled, nobody has won. */}
      {begun ? <Segmented label="What happens now" value={ends ? "over" : "on"} onChange={(v) => setEnds(v === "over")} items={[{ value: "on", label: "Play goes on" }, { value: "over", label: "No more play today" }]} /> : null}
      {!begun || !ends ? <RainView match={match} rain={rain} onChange={setRain} />
        : words ? (
          <>
            <T c="muted" figures center>{words.score}</T>
            <T v="title" figures center accessibilityLiveRegion="polite">{words.result}</T>
            <T c="muted" figures center>{words.why}</T>
            {words.notes.map((note) => <T key={note} v="small" c="warning" figures center>{note}</T>)}
          </>
        ) : <T c="muted" center>The target or the overs were changed already, and this sum is for one stop only. Work out the par score by hand, make the target one run more, then end the innings.</T>}
    </Sheet>
  );
}
