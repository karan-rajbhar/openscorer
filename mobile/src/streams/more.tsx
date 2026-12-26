import { SlidersHorizontal } from "lucide-react-native";
import { useState } from "react";
import { Choices } from "@/ui/choices";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { T } from "@/ui/text";
import { OBS_REPLAY_SETUP_STEPS } from "~/components/overlay/obs-bridge";
import { linkWith } from "~/lib/overlay/channel-link";
import { LATE_SECONDS, MORE } from "~/lib/overlay/stream-help";
import { sceneOf } from "~/lib/overlay-state";
import { GiveLink } from "./give-link";
import { Step } from "./how-to";
import type { Desk } from "./use-desk";

export const MoreRow = ({ onOpen }: { onOpen: () => void }) => <Row testID="stream-more" icon={SlidersHorizontal} title="More" note="A camera that is late, lines at the edges, sound" noteLines={0} onPress={onOpen} />;

const LATE = LATE_SECONDS.map((s) => [String(s), s ? `${s} s` : "Not at all"] as const);
/** Where another app lays something over the lower edge. */
const LIFT = "Higher up from the bottom edge";
const LIFTS = [["0", "No"], ["32", "A little"], ["64", "More"], ["96", "Most"]] as const;

/** What only few need. The link is for everybody; `may`: change what the stream shows. */
export function MoreOf({ link, desk, may }: { link: string; desk: Desk; may: boolean }) {
  const [late, setLate] = useState(0);
  const [edges, setEdges] = useState(false);
  return (
    <>
      <Choices label={MORE.late.title} items={LATE} value={String(late)} onChange={(s) => setLate(Number(s))} />
      <T v="small" c="muted">{MORE.late.note}</T>
      <List><SwitchRow testID="stream-edges" title={MORE.edges.title} note={MORE.edges.note} noteLines={0} on={edges} onToggle={() => setEdges(!edges)} /></List>
      {late || edges ? <GiveLink link={linkWith(link, { late, edges })} /> : null}
      {may && desk.loaded ? <Shown desk={desk} /> : null}
    </>
  );
}

function Shown({ desk: { now, choose } }: { desk: Desk }) {
  const { sound, showBug, marginOffsetPx } = sceneOf({}, now?.scene);
  return (
    <>
      <List>
        <SwitchRow testID="stream-sound" title={MORE.sound.title} note={MORE.sound.note} noteLines={0} on={sound} onToggle={() => choose({ type: "TOGGLE_AUDIO", audioEnabled: !sound }, MORE.sound.title)} />
        <SwitchRow testID="score-bar" title="The score bar" note="Off, there is only your video, and the graphics when they come" noteLines={0} on={showBug} onToggle={() => choose({ type: "TOGGLE_BUG", visible: !showBug }, "The score bar")} />
      </List>
      <Choices label={LIFT} items={LIFTS} value={String(marginOffsetPx)} onChange={(px) => choose({ type: "SET_MARGIN_OFFSET", marginOffsetPx: Number(px) }, LIFT)} />
      <SectionTitle title={MORE.replays.title} />
      <T c="muted">{MORE.replays.note}</T>
      {OBS_REPLAY_SETUP_STEPS.map((step, i) => <Step key={step} n={i + 1}>{step}</Step>)}
    </>
  );
}
