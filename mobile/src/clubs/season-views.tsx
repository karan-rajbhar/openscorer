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

export function NewSeason({ d: { club, seasons }, onView }: ViewProps) {
  const { act, busy } = useAct();
  const [typed, setTyped] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [current, setCurrent] = useState(true);
  const name = (typed ?? nextSeasonName(seasons, new Date().getFullYear())).trim();
  const backwards = Boolean(from && to && to < from);
  const add = () => act(() => createSeason(club.id, name, from || null, to || null, current), `${name} is added`).then((done) => done && onView({ at: "seasons" }));
  return (
    <>
      <Field testID="season-name" label="Name" value={typed ?? name} onChangeText={setTyped} maxLength={60} autoCapitalize="words" autoCorrect={false} returnKeyType="done" />
      <DateField label="First day" value={from} onChange={setFrom} optional />
      <DateField label="Last day" value={to} onChange={setTo} from={from || undefined} error={backwards ? "Before the first day" : null} optional />
      <T v="small" c="muted">With its days set, matches find their season by themselves.</T>
      <List><SwitchRow title="It is the current season" on={current} onToggle={() => setCurrent(!current)} /></List>
      <Button testID="add-season" wide label="Add the season" busy={busy} disabled={!name || backwards} onPress={() => void add()} />
    </>
  );
}
