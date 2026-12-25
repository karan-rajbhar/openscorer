import { CalendarRange, ChevronDown, UserRound } from "lucide-react-native";
import { useRef, useState } from "react";
import { Tiles } from "@/scoring/ball-sheets";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { DateField } from "@/ui/date-field";
import { Field, type FieldRef } from "@/ui/field";
import { List, SwitchRow } from "@/ui/list";
import { T } from "@/ui/text";
import type { Problem, TournamentForm } from "./form";
import { FORMATS } from "./page";

const OVERS = [5, 6, 8, 10, 12, 15, 20, 50].map((n) => ({ value: String(n), label: String(n) }));
const DAYS = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }));
const digits = (text: string) => text.replace(/\D/g, "");

interface Named { id: string; name: string }
const choices = (items: Named[]) => items.map((x) => [x.id, x.name] as const);

/** What a tournament is asked: first what it needs to begin, the rest when asked for. */
export function TournamentFields({ form, onChange, problem, clubs = [], seasons = [], all = false }: {
  form: TournamentForm; onChange: (part: Partial<TournamentForm>) => void; problem: Problem | null;
  /** The clubs it can be put under; none for one that is there already. */
  clubs?: Named[]; seasons?: Named[];
  /** Everything in sight: it is being changed. */
  all?: boolean;
}) {
  const [more, setMore] = useState(all);
  // Typed, a number stays in its field, also while it is on its way to 15.
  const [other, setOther] = useState(() => (OVERS.some((o) => o.value === form.overs) ? "" : form.overs));
  const wickets = useRef<FieldRef>(null);
  const about = useRef<FieldRef>(null);
  const wrong = (at: Problem["at"]) => (problem?.at === at ? problem.words : null);
  return (
    <>
      <Field testID="tournament-name" label="Name" value={form.name} onChangeText={(name) => onChange({ name })} placeholder="Summer Cup 2026" maxLength={100} autoCapitalize="words" returnKeyType="done" />
      <T v="label">How it is played</T>
      <Tiles items={FORMATS} value={form.format} onChange={(format) => onChange({ format })} />
      <T v="small" c="muted" accessibilityLiveRegion="polite">{FORMATS.find((f) => f.value === form.format)?.note}</T>
      {form.test ? null : (
        <>
          <T v="label">Overs a side</T>
          <Tiles across={4} items={OVERS} value={other ? null : form.overs} onChange={(overs) => { setOther(""); onChange({ overs }); }} />
          <Field label="Another number" value={other} onChangeText={(text) => { setOther(digits(text)); onChange({ overs: digits(text) }); }} error={other ? wrong("overs") : null} keyboardType="number-pad" maxLength={2} placeholder="7" returnKeyType="done" />
        </>
      )}
      <DateField label="First day" optional value={form.start} onChange={(start) => onChange({ start })} />
      <DateField label="Last day, if you know it" optional value={form.end} from={form.start || undefined} onChange={(end) => onChange({ end })} error={wrong("end")} />
      {more ? (
        <>
          {clubs.length > 0 ? <Choices label="Club" items={choices(clubs)} value={form.clubId} onChange={(clubId) => onChange({ clubId })} /> : null}
          {seasons.length > 0 ? <Choices label="Season of the club" items={choices(seasons)} value={form.seasonId} onChange={(seasonId) => onChange({ seasonId })} /> : null}
          <Field label="Ground" value={form.venue} onChangeText={(venue) => onChange({ venue })} placeholder="Where you play" maxLength={120} autoCapitalize="words" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => wickets.current?.focus()} />
          <Field ref={wickets} label="Wickets a side" value={form.wickets} onChangeText={(text) => onChange({ wickets: digits(text) })} error={wrong("wickets")} keyboardType="number-pad" maxLength={2} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => about.current?.focus()} />
          <List>
            <SwitchRow testID="last-batter" icon={UserRound} title="The last batter bats on alone" on={form.alone} onToggle={() => onChange({ alone: !form.alone })} />
            <SwitchRow icon={CalendarRange} title="Test matches" note="Two innings a side over days, without a limit of overs" on={form.test} onToggle={() => onChange({ test: !form.test })} />
          </List>
          {form.test ? <><T v="label">Days a match</T><Tiles across={5} items={DAYS} value={form.days} onChange={(days) => onChange({ days })} /></> : null}
          <Field ref={about} label="About" value={form.about} onChangeText={(text) => onChange({ about: text })} placeholder="Prizes, rules, whom to call" maxLength={2000} multiline style={{ minHeight: 96, textAlignVertical: "top" }} />
        </>
      ) : <Button look="ghost" icon={ChevronDown} label={clubs.length ? "Club, ground and more" : "Ground and more"} onPress={() => setMore(true)} />}
    </>
  );
}
