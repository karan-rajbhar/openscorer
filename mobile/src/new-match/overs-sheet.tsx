import { useState } from "react";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { fieldError, LIMITS, TEST_DAYS_DEFAULT } from "~/app/matches/create/match-setup";
import { followOnLeadFor } from "~/lib/multi-innings";
import { inningsOf, lengthOfTournament, withLength, type Innings } from "./setup";
import type { NewMatch } from "./use-new-match";

const DAYS = Array.from({ length: LIMITS.days.max }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

/** A length that has no tile: another number of overs, two innings each, a Test. */
export function OversSheet({ m, open, onClose }: { m: NewMatch; open: boolean; onClose: () => void }) {
  const { rules, setRules, tournament } = m;
  const now = { open, innings: inningsOf(rules), overs: String(rules.oversPerInnings), days: rules.days };
  const [typed, setTyped] = useState(now);
  // Opened again, it begins with what holds by then.
  if (typed.open !== open) setTyped(now);
  const { innings, overs, days } = typed;
  const wrong = innings === "test" ? null : !overs ? "Type the overs" : fieldError(innings === "two" ? "inningsOvers" : "overs", Number(overs));
  const change = (to: Innings) =>
    // A Test is five days unless it is said otherwise, any other two innings one.
    to !== innings && setTyped({ ...typed, innings: to, days: to === "test" ? TEST_DAYS_DEFAULT : 1 });
  const set = () => {
    setRules(withLength(rules, innings, Number(overs), days));
    onClose();
  };
  return (
    <Sheet
      open={open} onClose={onClose} title="Overs and innings" note={tournament && lengthOfTournament(rules, tournament)}
      footer={<Button testID="set-overs" wide label={wrong ?? "Set it"} disabled={Boolean(wrong)} onPress={set} />}
    >
      <Segmented<Innings> label="Innings" value={innings} onChange={change} items={[{ value: "one", label: "One innings" }, { value: "two", label: "Two innings" }, { value: "test", label: "Test" }]} />
      {innings === "test" ? <T c="muted">Each side bats twice, with no limit of overs.</T> : (
        <Field
          testID="overs-number" autoFocus={innings === "one"} selectTextOnFocus label={innings === "two" ? "Overs an innings" : "Overs a side"} value={overs} onChangeText={(v) => setTyped({ ...typed, overs: v.replace(/\D/g, "") })}
          keyboardType="number-pad" maxLength={3} returnKeyType="done" error={overs ? wrong : null} hint={innings === "two" ? "Each side bats twice." : undefined}
        />
      )}
      {innings === "one" ? null : (
        <>
          <T v="label">Days</T>
          <Segmented label="Days" value={String(days)} onChange={(v) => setTyped({ ...typed, days: Number(v) })} items={DAYS} />
          <T v="small" c="muted">{`Follow-on: ${followOnLeadFor(days)} or more runs behind`}</T>
        </>
      )}
    </Sheet>
  );
}
