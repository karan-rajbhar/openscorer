import { useState } from "react";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { withoutContact } from "~/lib/auction/names";
import { PERSON_NAME_MAX, personNameError } from "~/lib/person-name";

interface NameFormProps {
  /** As it is now. */
  name: string;
  busy: boolean;
  /** Why nothing can be sent now: it is said on the button. */
  stopped?: string | null;
  onSave: (name: string) => void;
  onKeep: () => void;
}

/** The name of a player without an account, whole, to put right: on the team's page, and while a match is scored. */
export function NameForm({ name, busy, stopped, onSave, onKeep }: NameFormProps) {
  const [typed, setTyped] = useState(name);
  const to = withoutContact(typed);
  const wrong = personNameError(to);
  const ready = !busy && !stopped && !wrong && to !== name;
  const save = () => { if (ready) onSave(to); };
  return (
    <>
      {/* An older name may be a longer one. */}
      <Field testID="player-name" label="Name" value={typed} onChangeText={setTyped} error={wrong} hint="Squads and scorecards show the new one" maxLength={Math.max(PERSON_NAME_MAX, name.length)} autoFocus autoCapitalize="words" autoCorrect={false} autoComplete="off" returnKeyType="done" onSubmitEditing={save} />
      <Button testID="save-name" wide label={stopped ?? "Save the name"} busy={busy} disabled={!ready} onPress={save} />
      <Button wide look="ghost" label="Keep it as it is" disabled={busy} onPress={onKeep} />
    </>
  );
}
