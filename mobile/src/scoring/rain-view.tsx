import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { oversSaid } from "@/matches/match-words";
import { Field } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { T } from "@/ui/text";
import { dlsRevisionFor } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";
import { afterRain, begun, stopWords, type Rain } from "./rain";
import { Stepper } from "./stepper";

const Pair = ({ children: [one, two] }: { children: [ReactNode, ReactNode] }) => (
  <View style={{ flexDirection: "row", gap: 12 }}>
    <View style={{ flex: 1 }}>{one}</View>
    <View style={{ flex: 1 }}>{two}</View>
  </View>
);

/** The target after rain: all of it is filled in from the score, and only the overs are left to choose. */
export function RainView({ match, rain, onChange }: { match: Match; rain: Rain; onChange: (rain: Rain) => void }) {
  /** The score is not what it goes by: they type it. */
  const [typed, setTyped] = useState(false);
  const set = (part: Partial<Rain>) => onChange({ ...rain, ...part });
  const now = afterRain(match, rain);
  /** The second stop: these sums, and their par score, are for one. */
  const second = dlsRevisionFor(match, 2) !== null;
  return (
    <>
      {typed ? (
        <>
          <T v="label" c="muted">First innings</T>
          <Pair>
            <Field label="Runs" value={rain.runs} onChangeText={(runs) => set({ runs })} keyboardType="number-pad" maxLength={4} />
            <Field label="Overs a side" value={rain.overs} onChangeText={(overs) => set({ overs })} keyboardType="number-pad" maxLength={2} hint="As planned at the start" />
          </Pair>
          <T v="label" c="muted">When play stopped in the chase</T>
          <Pair>
            <Field label="Overs bowled" value={rain.bowled} onChangeText={(bowled) => set({ bowled })} keyboardType="decimal-pad" maxLength={4} hint="0 if it had not begun" />
            <Field label="Wickets down" value={rain.down} onChangeText={(down) => set({ down })} keyboardType="number-pad" maxLength={1} />
          </Pair>
        </>
      ) : (
        <List>
          <Row testID="rain-first" title="First innings" note={`${rain.runs} in ${oversSaid(String(rain.overs))}`} onPress={() => setTyped(true)} />
          <Row testID="rain-stop" title="Play stopped" note={stopWords(rain)} onPress={() => setTyped(true)} />
        </List>
      )}
      {now ? (
        <>
          <T v="label" c="muted">{begun(rain.bowled) ? `Overs for the whole chase, with the ${rain.bowled} bowled already` : "Overs for the chase"}</T>
          <List><Stepper testID="rain-overs" title="Overs" one="over" value={now.overs} min={now.min} max={now.max} onChange={(chase) => set({ chase })} /></List>
          <T v="title" figures center accessibilityLiveRegion="polite">{`${now.target} in ${oversSaid(String(now.overs))}`}</T>
          {now.reached ? <T c="warning" center>They have these runs already: this target ends the match.</T>
            : now.par === null || second ? null : <T c="muted" figures center>{`If play does not go on, more than ${now.par} wins and ${now.par} is a tie.`}</T>}
        </>
      ) : null}
      <T v="small" c="muted" center>
        {second ? "This chase has a new target already. For a second stop, work it out by hand: this is for one stop only."
          : "By the published DLS table, for one stop. After a second one, change the target by hand."}
      </T>
    </>
  );
}
