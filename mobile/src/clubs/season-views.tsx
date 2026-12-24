import { CalendarCheck, Plus, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { callAction } from "@/bridge/call-action";
import type { ClubSeason } from "@/data/club";
import { useAct } from "@/data/use-act";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { DateField } from "@/ui/date-field";
import { Field } from "@/ui/field";
import { List, Row, SwitchRow } from "@/ui/list";
import { T } from "@/ui/text";
import { createSeason, deleteSeason } from "~/app/clubs/actions";
import type { setCurrentSeason } from "~/app/clubs/club-viewer";
import { dateRange } from "~/lib/dates";
import { nextSeasonName } from "./club";
import type { ViewProps } from "./club-sheet";
import { useDraft } from "./use-draft";

const makeCurrent = callAction("clubs", "setCurrentSeason") as typeof setCurrentSeason;

/** The club's seasons; a tap on one says what can be done with it. */
export function Seasons({ d: { seasons }, onView }: ViewProps) {
  return (
    <>
      {seasons.length ? (
        <List>
          {seasons.map((s) => (
            <Row
              key={s.id}
              title={s.name}
              note={dateRange(s.start_date, s.end_date)}
              end={s.is_current ? <View><Chip tone="soft" label="Current" /></View> : undefined}
              onPress={s.is_current ? undefined : () => onView({ at: "season", season: s })}
            />
          ))}
        </List>
      ) : null}
      <Button testID="new-season" wide look={seasons.length ? "soft" : "primary"} icon={Plus} label="New season" onPress={() => onView({ at: "new-season" })} />
    </>
  );
}

export function SeasonMenu({ d: { club }, season, onView }: ViewProps & { season: ClubSeason }) {
  const { act, busy } = useAct();
  return (
    <List>
      <Row icon={CalendarCheck} title="Make it the current season" disabled={busy} onPress={() => void act(() => makeCurrent(club.id, season.id), `${season.name} is the current season`).then((done) => done && onView({ at: "seasons" }))} />
      <Row icon={Trash2} danger title="Delete the season" disabled={busy} onPress={() => onView({ at: "drop-season", season })} />
    </List>
  );
}

export function DropSeason({ d: { club }, season, onView }: ViewProps & { season: ClubSeason }) {
  const { act, busy } = useAct();
  const back = () => onView({ at: "seasons" });
  return (
    <>
      <Button testID="delete-season" wide look="danger" label="Delete the season" busy={busy} onPress={() => void act(() => deleteSeason(season.id, club.id), `${season.name} is deleted`).then((done) => done && back())} />
      <Button wide look="ghost" label="Keep it" onPress={back} />
    </>
  );
}

const EMPTY = { typed: null as string | null, from: "", to: "", current: true };
const drafts = new Map<string, typeof EMPTY>();

export function NewSeason({ d: { club, seasons }, onView }: ViewProps) {
  const { act, busy } = useAct();
  const { now: { typed, from, to, current }, set, done } = useDraft(drafts, club.id, EMPTY);
  // The one just added may not be in the list yet: the suggestion goes along with it until it is asked for. Then it stays, as after a lost answer that one may be in the list, and a second tap would add the next year.
  const [asked, setAsked] = useState<string | null>(null);
  const name = (typed ?? asked ?? nextSeasonName(seasons, new Date().getFullYear())).trim();
  const backwards = Boolean(from && to && to < from);
  const add = () => {
    setAsked(name);
    return act(async () => {
      const answer = await createSeason(club.id, name, from || null, to || null, current);
      if (!answer.error) done();
      return answer;
    }, `${name} is added`).then((added) => added && onView({ at: "seasons" }));
  };
  return (
    <>
      <Field testID="season-name" label="Name" value={typed ?? name} selectTextOnFocus={typed === null} onChangeText={(v) => set({ typed: v })} maxLength={60} autoCapitalize="words" autoCorrect={false} returnKeyType="done" />
      <DateField label="First day" value={from} onChange={(v) => set({ from: v })} optional />
      <DateField label="Last day" value={to} onChange={(v) => set({ to: v })} from={from || undefined} error={backwards ? "Before the first day" : null} optional />
      <T v="small" c="muted">With its days set, matches find their season by themselves.</T>
      <List><SwitchRow title="It is the current season" on={current} onToggle={() => set({ current: !current })} /></List>
      <Button testID="add-season" wide label="Add the season" busy={busy} disabled={!name || backwards} onPress={() => void add()} />
    </>
  );
}
