"use client";

import { useId, useState } from "react";
import {
  ChoiceGroup,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ds/field";
import { MOST_A_DAY, MOST_PITCHES, type MatchToPlan } from "~/lib/timetable";
import {
  comesTo,
  EVERY,
  lasts,
  minuteChoices,
  type When,
} from "~/lib/timetable-page";

const upTo = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));
/** The choice for a number of minutes that has none of its own. */
const OTHER = "other";

/** "A match takes": one of the usual lengths, or a number typed. */
function MinutesFields({
  minutes,
  onChange,
}: {
  minutes: number;
  onChange: (minutes: number) => void;
}) {
  const name = useId();
  // What was filled in stays among the choices.
  const [usual] = useState(minutes);
  const [typed, setTyped] = useState<string | null>(null);
  const type = (text: string) => {
    setTyped(text);
    onChange(Number(text));
  };
  const choose = (choice: string) => {
    if (choice === OTHER) return type("");
    setTyped(null);
    onChange(Number(choice));
  };
  return (
    <>
      <ChoiceGroup
        legend="A match takes"
        name={name}
        value={typed === null ? String(minutes) : OTHER}
        onChange={choose}
        options={[
          ...minuteChoices(usual).map((m) => ({
            value: String(m),
            label: lasts(m),
          })),
          { value: OTHER, label: "Other" },
        ]}
      />
      {typed !== null && (
        <Field
          label="Minutes"
          hint="From the start of a match to the start of the next"
        >
          {(control) => (
            <Input
              {...control}
              autoFocus
              inputMode="numeric"
              maxLength={3}
              value={typed}
              onChange={(e) => type(e.target.value.replace(/\D/g, ""))}
            />
          )}
        </Field>
      )}
    </>
  );
}

/**
 * "When are they played?", with good answers filled in and what comes out
 * under them. Of a single match only its day and time are asked.
 */
export function WhenFields({
  value,
  onChange,
  toPlan,
}: {
  value: When;
  onChange: (part: Partial<When>) => void;
  toPlan: readonly MatchToPlan[];
}) {
  const id = useId();
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First match day">
          {(control) => (
            <Input
              {...control}
              type="date"
              value={value.day}
              onChange={(e) => onChange({ day: e.target.value })}
              required
            />
          )}
        </Field>
        <Field label="Start time">
          {(control) => (
            <Input
              {...control}
              type="time"
              value={value.time}
              onChange={(e) => onChange({ time: e.target.value })}
              required
            />
          )}
        </Field>
      </div>
      {toPlan.length > 1 && (
        <>
          <ChoiceGroup
            legend="When are they played?"
            name={`${id}-every`}
            value={value.every}
            onChange={(every) => onChange({ every })}
            options={EVERY}
          />
          <MinutesFields
            minutes={value.minutes}
            onChange={(minutes) => onChange({ minutes })}
          />
          <ChoiceGroup
            legend="Pitches"
            name={`${id}-pitches`}
            value={String(value.pitches)}
            onChange={(pitches) => onChange({ pitches: Number(pitches) })}
            options={upTo(MOST_PITCHES).map((n) => ({ value: n, label: n }))}
          />
          {value.perDay > 0 && value.every !== "once" && (
            <Field label="Matches a day">
              {(control) => (
                <Select
                  value={String(value.perDay)}
                  onValueChange={(n) => onChange({ perDay: Number(n) })}
                >
                  <SelectTrigger {...control}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {upTo(Math.min(MOST_A_DAY, toPlan.length)).map((n) => (
                      <SelectItem key={n} value={n}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <div
            aria-live="polite"
            className="text-sm font-medium text-foreground"
          >
            {comesTo(toPlan, value).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
