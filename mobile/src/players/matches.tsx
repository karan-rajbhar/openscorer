import { useEffect, useRef, useState, type ComponentRef } from "react";
import { useWindowDimensions, View } from "react-native";
import { List, SectionTitle } from "@/ui/list";
import { Bone } from "@/ui/states";
import type { Match } from "~/lib/match-types";
import { byMonth, type Played } from "./figures";
import { PlayedLine } from "./match-line";
import { Next } from "./overview";

/** Shown, and read, at a time. */
const STEP = 20;

/** Every match they did something in, under its month; more as the end comes near. */
export function Matches({ records, next, teamIds }: { records: readonly Played[]; next: Match[]; teamIds: ReadonlySet<string> }) {
  const [steps, setSteps] = useState(1);
  const shown = records.slice(0, steps * STEP);
  return (
    <>
      {next.length > 0 && <Next matches={next} teamIds={teamIds} />}
      {byMonth(shown).map((m) => (
        <View key={m.month} style={{ gap: 10 }}>
          <SectionTitle title={m.month} />
          <List>{m.records.map((r) => <PlayedLine key={r.match_id} record={r} teamIds={teamIds} />)}</List>
        </View>
      ))}
      {shown.length < records.length && <End onNear={() => setSteps(steps + 1)} />}
    </>
  );
}

const LOOK_MS = 250;

/**
 * The end of what is shown. The page that scrolls is not this tab's
 * (`TabbedPage`) and tells nobody how far it is, so this looks for itself:
 * less than a screen below the edge, and the next step comes.
 */
function End({ onNear }: { onNear: () => void }) {
  const view = useRef<ComponentRef<typeof View>>(null);
  const { height } = useWindowDimensions();
  useEffect(() => {
    const look = setInterval(() => view.current?.measureInWindow((_x, y) => { if (y < height * 2) onNear(); }), LOOK_MS);
    return () => clearInterval(look);
  }, [height, onNear]);
  return <View ref={view} collapsable={false}><Bone height={60} /></View>;
}
