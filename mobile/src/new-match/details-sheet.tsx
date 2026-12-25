import { Check, CircleDot, PencilLine, Shield, Trophy } from "lucide-react-native";
import { useRef, useState } from "react";
import { View } from "react-native";
import { Stepper } from "@/scoring/stepper";
import { Button } from "@/ui/button";
import { DateField, TimeField } from "@/ui/date-field";
import { Field, type FieldRef } from "@/ui/field";
import { List, Row, SwitchRow } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { defaultTitle, LIMITS } from "~/app/matches/create/match-setup";
import { clubSideOptions } from "~/lib/club-side-text";
import { extrasWords, umpireWords } from "./setup";
import type { NewMatch } from "./use-new-match";

const TITLE = { all: "Details", tournament: "Tournament", club: "Club", extras: "Balls, wides and no-balls", names: "Name and umpires" };
type Part = keyof typeof TITLE;

/** All a match can also have. Whatever is chosen holds at once; leaving a part goes back to the list. */
export function DetailsSheet({ m, open, onClose }: { m: NewMatch; open: boolean; onClose: () => void }) {
  const [part, setPart] = useState<Part>("all");
  const back = () => setPart("all");
  const leave = part === "all" ? onClose : back;
  return (
    <Sheet open={open} onClose={leave} title={TITLE[part]} footer={part === "tournament" ? undefined : <Button testID="details-done" wide label="Done" onPress={leave} />}>
      {part === "all" ? <All m={m} onPart={setPart} />
        : part === "tournament" ? <Pick none="None: a match of its own" items={m.tournaments} value={m.tournament?.id ?? ""} onPick={(id) => { m.playIn(id); back(); }} />
        : part === "club" ? <Club m={m} />
        : part === "extras" ? <Extras m={m} />
        : <Names m={m} onDone={back} />}
    </Sheet>
  );
}

function All({ m, onPart }: { m: NewMatch; onPart: (part: Part) => void }) {
  const { details: d, rules } = m;
  const counts = m.club && m.sides[1] && m.sides[2] ? clubSideOptions(m.sides[1].name, m.sides[2].name).find((o) => o.value === m.clubSide)?.label : null;
  return (
    <>
      <Segmented label="When" value={d.later ? "later" : "now"} onChange={(when) => m.setDetails({ later: when === "later" })} items={[{ value: "now", label: "Now" }, { value: "later", label: "Later" }]} />
      {d.later ? (
        <>
          <DateField label="Day" value={d.day} onChange={(day) => m.setDetails({ day })} />
          <TimeField label="Time" value={d.time} onChange={(time) => m.setDetails({ time })} />
        </>
      ) : null}
      <Field testID="ground" label="Ground" value={d.venue} onChangeText={(venue) => m.setDetails({ venue })} placeholder="Where you play" maxLength={120} autoCapitalize="words" returnKeyType="done" />
      <List>
        <Stepper testID="wickets" title="Wickets a side" one="wicket" value={rules.wicketsPerInnings} {...LIMITS.wickets} onChange={(wicketsPerInnings) => m.setRules({ ...rules, wicketsPerInnings })} />
        {/* Its matches take this from a tournament. */}
        {m.tournament ? null : <SwitchRow testID="last-batter" title="The last batter bats on alone" on={rules.lastManStands} onToggle={() => m.setRules({ ...rules, lastManStands: !rules.lastManStands })} />}
      </List>
      <List>
        {m.tournaments.length > 0 ? <Row testID="part-tournament" icon={Trophy} title={TITLE.tournament} note={m.tournament?.name ?? "None"} onPress={() => onPart("tournament")} /> : null}
        {!m.tournament && m.clubs.length > 0 ? <Row testID="part-club" icon={Shield} title={TITLE.club} note={m.club ? [m.club.name, counts].filter(Boolean).join(" · ") : "None"} onPress={() => onPart("club")} /> : null}
        <Row testID="part-extras" icon={CircleDot} title={TITLE.extras} note={extrasWords(rules)} onPress={() => onPart("extras")} />
        <Row testID="part-names" icon={PencilLine} title={TITLE.names} note={[d.title.trim() || defaultTitle(m.sides[1], m.sides[2]), umpireWords(d)].filter(Boolean).join(", ")} onPress={() => onPart("names")} />
      </List>
    </>
  );
}

function Pick({ none, items, value, onPick }: { none: string; items: readonly { id: string; name: string }[]; value: string; onPick: (id: string) => void }) {
  const colors = useColors();
  return (
    <List>
      {[{ id: "", name: none }, ...items].map(({ id, name }) => (
        <Row key={id} testID={`pick-${name}`} title={name} chosen={id === value} end={id === value ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => onPick(id)} />
      ))}
    </List>
  );
}

function Club({ m }: { m: NewMatch }) {
  const colors = useColors();
  const { 1: team1, 2: team2 } = m.sides;
  return (
    <>
      <Pick none="None" items={m.clubs} value={m.club?.id ?? ""} onPick={m.setClub} />
      {m.club && team1 && team2 ? (
        <>
          <T v="strong">{`Whose stats count for ${m.club.name}?`}</T>
          <List>
            {clubSideOptions(team1.name, team2.name).map((o) => (
              <Row key={o.value} testID={`counts-${o.value}`} title={o.label} note={o.description} chosen={o.value === m.clubSide} end={o.value === m.clubSide ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => m.setClubSide(o.value)} />
            ))}
          </List>
        </>
      ) : null}
    </>
  );
}

const EXTRAS = [
  ["wideCountsAsBallFaced", "A wide is a ball faced", "It counts among the batter's balls"],
  ["wideRunsToBatsman", "Wide runs go to the batter", "Also the one for the wide itself"],
  ["noballExtrasToBatsman", "No-ball runs go to the batter", "Also the one for the no-ball itself"],
] as const;

function Extras({ m: { rules, setRules } }: { m: NewMatch }) {
  return (
    <>
      <List><Stepper testID="balls" title="Balls in an over" one="ball" value={rules.ballsPerOver} {...LIMITS.ballsPerOver} onChange={(ballsPerOver) => setRules({ ...rules, ballsPerOver })} /></List>
      <List>
        {EXTRAS.map(([rule, title, note]) => <SwitchRow key={rule} testID={`rule-${rule}`} title={title} note={note} on={rules[rule]} onToggle={() => setRules({ ...rules, [rule]: !rules[rule] })} />)}
      </List>
      <T v="small" c="muted" center>Most matches have all three off.</T>
    </>
  );
}

function Names({ m: { details: d, setDetails, sides }, onDone }: { m: NewMatch; onDone: () => void }) {
  const first = useRef<FieldRef>(null);
  const second = useRef<FieldRef>(null);
  const next = { autoCapitalize: "words", returnKeyType: "next", submitBehavior: "submit" } as const;
  return (
    <>
      <Field {...next} testID="match-name" label="Match name" value={d.title} onChangeText={(title) => setDetails({ title })} placeholder={defaultTitle(sides[1], sides[2]) || "Lions vs Tigers"} hint="Left empty, it is the two teams." maxLength={300} onSubmitEditing={() => first.current?.focus()} />
      <Field {...next} ref={first} testID="umpire-1" label="First umpire" value={d.umpire1} onChangeText={(umpire1) => setDetails({ umpire1 })} maxLength={120} onSubmitEditing={() => second.current?.focus()} />
      <Field {...next} ref={second} testID="umpire-2" label="Second umpire" value={d.umpire2} onChangeText={(umpire2) => setDetails({ umpire2 })} maxLength={120} returnKeyType="done" submitBehavior="blurAndSubmit" onSubmitEditing={onDone} />
    </>
  );
}
