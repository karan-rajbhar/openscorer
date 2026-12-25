import { useState } from "react";
import { View } from "react-native";
import { Tiles } from "@/scoring/ball-sheets";
import { Stepper } from "@/scoring/stepper";
import { DateField, TimeField } from "@/ui/date-field";
import { Field } from "@/ui/field";
import { List } from "@/ui/list";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { todayLocalDateInput } from "~/lib/local-datetime";
import { MOST_A_DAY, MOST_PITCHES, type MatchToPlan } from "~/lib/timetable";
import { comesTo, EVERY, lasts, minuteChoices, type When } from "~/lib/timetable-page";

/** The tile for a number that has none: until it is typed there is none. */
const OTHER = 0;

interface WhenFieldsOf {
  value: When;
  onChange: (part: Partial<When>) => void;
  /** Whose timetable it is: what comes out is said under the questions. */
  toPlan: readonly MatchToPlan[];
}

/** "When are they played?", with good answers filled in. Of a single match only its day and time are asked. */
export function WhenFields({ value, onChange, toPlan }: WhenFieldsOf) {
  // What was filled in stays among the choices.
  const [usual] = useState(value.minutes);
  const [typed, setTyped] = useState<string | null>(null);
  const lines = comesTo(toPlan, value);
  const take = (minutes: number, text: string | null = null) => {
    setTyped(text);
    onChange({ minutes });
  };
  return (
    <>
      <DateField label="First match" value={value.day} from={todayLocalDateInput()} onChange={(day) => onChange({ day })} />
      <TimeField label="Starts at" value={value.time} onChange={(time) => onChange({ time })} />
      {toPlan.length > 1 ? (
        <>
          <T v="label">When are they played?</T>
          <Segmented label="When are they played?" items={EVERY} value={value.every} onChange={(every) => onChange({ every })} />
          <T v="label">A match takes</T>
          <Tiles
            across={3} items={[...minuteChoices(usual).map((minutes) => ({ value: minutes, label: lasts(minutes) })), { value: OTHER, label: "Other" }]}
            value={typed === null ? value.minutes : OTHER}
            onChange={(minutes) => take(minutes, minutes === OTHER ? "" : null)}
          />
          {typed === null ? null : <Field autoFocus testID="match-minutes" label="Minutes" hint="From the start of a match to the start of the next" value={typed} onChangeText={(text) => { const digits = text.replace(/\D/g, ""); take(Number(digits), digits); }} keyboardType="number-pad" maxLength={3} returnKeyType="done" />}
          <List>
            <Stepper title="Pitches" note={value.pitches > 1 ? "Each match says on which" : null} one="pitch" min={1} max={MOST_PITCHES} value={value.pitches} onChange={(pitches) => onChange({ pitches })} />
            {value.perDay && value.every !== "once" ? <Stepper title="Matches a day" one="match" min={1} max={Math.min(MOST_A_DAY, toPlan.length)} value={value.perDay} onChange={(perDay) => onChange({ perDay })} /> : null}
          </List>
          <View accessibilityLiveRegion="polite">{lines.map((line) => <T key={line} v="strong">{line}</T>)}</View>
        </>
      ) : null}
    </>
  );
}
