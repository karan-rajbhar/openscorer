import { useRef, useState } from "react";
import { Button } from "@/ui/button";
import { DateField, TimeField } from "@/ui/date-field";
import { Field, type FieldRef } from "@/ui/field";
import type { RescheduleInput } from "~/app/matches/reschedule";
import type { Match } from "~/lib/match-types";
import { moveOf, whenOf, type When } from "./more";

/** Another day, time, ground or umpire: in the match's own sheet and in its tournament's. `onSave` is told what to send. */
export function MoveForm({ match, busy, onSave }: { match: Match; busy: boolean; onSave: (move: RescheduleInput) => void }) {
  const [when, setWhen] = useState(() => whenOf(match));
  const first = useRef<FieldRef>(null);
  const second = useRef<FieldRef>(null);
  const set = (part: Partial<When>) => setWhen((w) => ({ ...w, ...part }));
  const move = moveOf(match, when);
  const next = { autoCapitalize: "words", returnKeyType: "next", submitBehavior: "submit" } as const;
  return (
    <>
      <DateField label="Day" value={when.day} onChange={(day) => set({ day })} />
      <TimeField label="Starts at" value={when.time} onChange={(time) => set({ time })} />
      <Field {...next} testID="ground" label="Ground" value={when.venue} onChangeText={(venue) => set({ venue })} placeholder="Where they play" maxLength={300} onSubmitEditing={() => first.current?.focus()} />
      <Field {...next} ref={first} testID="umpire-1" label="First umpire" value={when.umpire1} onChangeText={(umpire1) => set({ umpire1 })} maxLength={120} onSubmitEditing={() => second.current?.focus()} />
      <Field {...next} ref={second} testID="umpire-2" label="Second umpire" value={when.umpire2} onChangeText={(umpire2) => set({ umpire2 })} maxLength={120} returnKeyType="done" submitBehavior="blurAndSubmit" />
      <Button testID="move-match" wide label={when.day ? "Save" : "Choose a day"} disabled={!move} busy={busy} onPress={() => move && onSave(move)} />
    </>
  );
}
