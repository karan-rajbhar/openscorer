import { ChevronDown } from "lucide-react-native";
import { useRef, useState } from "react";
import { View } from "react-native";
import { useClubMembers, type Honour } from "@/data/club";
import { useAct } from "@/data/use-act";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Field, SearchField, type FieldRef } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { inductHallOfFame, removeHallOfFame } from "~/app/clubs/actions";
import { byName } from "~/lib/player-order";
import { textHas } from "~/lib/utils";
import { honourWord, HONOURS } from "./club";
import type { ViewProps } from "./club-sheet";
import { useDraft, type Draft } from "./use-draft";

interface Person { id: string; full_name: string; avatar_url: string | null }

interface NewHonour { person: Person | null; kind: string; title: string | null; figure: string; year: string; words: string }
const EMPTY: NewHonour = { person: null, kind: "legend", title: null, figure: "", year: "", words: "" };
const drafts = new Map<string, NewHonour>();

/** Who, then for what. The words are filled in from the kind: what is typed takes their place. */
export function AddHonour(p: ViewProps) {
  const draft = useDraft(drafts, p.d.club.id, EMPTY);
  const { person } = draft.now;
  return person ? <HonourForm {...p} {...draft} person={person} /> : <PickMember {...p} onPick={(chosen) => draft.set({ person: chosen })} />;
}

function PickMember({ d: { club }, onPick }: ViewProps & { onPick: (person: Person) => void }) {
  const query = useClubMembers(club.id);
  const [typed, setTyped] = useState("");
  const q = typed.trim();
  const people = byName((query.data?.members ?? []).flatMap((m) => m.user ?? []).filter((u) => !q || textHas(u.full_name, q)), (u) => u.full_name);
  return (
    <>
      <SearchField value={typed} onChange={setTyped} placeholder="Whose honour?" />
      {!query.data ? (loadState(query) === "loading" ? <Bone height={280} round={radius.lg} /> : <CouldNotLoad what="the members" error={query.error} onRetry={() => void query.refetch()} />)
        : people.length ? <List>{people.slice(0, 40).map((u) => <Row key={u.id} title={u.full_name} lead={<Avatar name={u.full_name} url={u.avatar_url} size={36} />} end={<View />} onPress={() => onPick(u)} />)}</List>
        : <T c="muted" center>{`No member is called "${q}". Honours are for members of the club.`}</T>}
      {people.length > 40 ? <T v="small" c="muted" center>There are more. Type more of the name.</T> : null}
    </>
  );
}

function HonourForm({ d: { club }, person, now: { kind, title, figure, year, words }, set, done, onClose }: ViewProps & Draft<NewHonour> & { person: Person }) {
  const colors = useColors();
  const { act, busy } = useAct();
  const yearField = useRef<FieldRef>(null);
  const wordsField = useRef<FieldRef>(null);
  const name = title ?? honourWord(kind);
  const add = () => act(async () => {
    const answer = await inductHallOfFame(club.id, { playerId: person.id, category: kind, title: name.trim(), description: words.trim(), seasonOrYear: year.trim(), recordMetric: figure.trim() });
    if (!answer.error) done();
    return answer;
  }, `${person.full_name} is in the honours`).then((added) => added && onClose());
  return (
    <>
      <List><Row title={person.full_name} note="Tap to choose someone else" lead={<Avatar name={person.full_name} url={person.avatar_url} size={40} />} end={<ChevronDown size={18} color={colors.mutedText} />} onPress={() => set({ person: null })} /></List>
      <Choices label="What for" items={HONOURS} value={kind} onChange={(v) => set({ kind: v || kind })} />
      <Field testID="honour-title" label="Honour" value={name} selectTextOnFocus={title === null} onChangeText={(v) => set({ title: v })} maxLength={120} autoCapitalize="sentences" returnKeyType="done" />
      <Field testID="honour-figure" label="Figure, if there is one" value={figure} onChangeText={(v) => set({ figure: v })} maxLength={120} placeholder="1,420 runs" autoCapitalize="none" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => yearField.current?.focus()} />
      <Field ref={yearField} testID="honour-year" label="Year or season" value={year} onChangeText={(v) => set({ year: v })} maxLength={40} placeholder="2024/25" autoCapitalize="none" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => wordsField.current?.focus()} />
      <Field ref={wordsField} testID="honour-words" label="A few words about it" value={words} onChangeText={(v) => set({ words: v })} maxLength={500} multiline textAlignVertical="top" style={{ minHeight: 84 }} />
      <Button testID="add-honour" wide label="Add the honour" busy={busy} disabled={!name.trim()} onPress={() => void add()} />
    </>
  );
}

export function DropHonour({ d: { club }, honour, onClose }: ViewProps & { honour: Honour }) {
  const { act, busy } = useAct();
  return (
    <>
      <Button testID="remove-honour" wide look="danger" label="Remove it" busy={busy} onPress={() => void act(() => removeHallOfFame(honour.id, club.id), "The honour is removed").then((done) => done && onClose())} />
      <Button wide look="ghost" label="Keep it" onPress={onClose} />
    </>
  );
}
