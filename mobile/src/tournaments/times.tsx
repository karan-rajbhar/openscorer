import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Clock, Share2 } from "lucide-react-native";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { tournamentKey, type TournamentPage } from "@/data/tournament";
import { Tiles } from "@/scoring/ball-sheets";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { Segmented, Tabs } from "@/ui/tabs";
import { T } from "@/ui/text";
import { rescheduleMatches } from "~/app/matches/reschedule";
import { useAsSent } from "~/lib/hooks/useAsSent";
import { AMOUNTS, OTHER, useLater, WAYS } from "~/lib/hooks/useLater";
import { useWhen } from "~/lib/hooks/useWhen";
import { matchCount } from "~/lib/timetable";
import { againMoves, daysToCome, movedTo, presentWhen, toPlanAgain, type MatchMove } from "~/lib/timetable-moves";
import { toSend } from "~/lib/timetable-page";
import { cupOf } from "./make-matches";
import { useSend } from "./send";
import { ALL_BEGAN } from "./send-times";
import type { SheetView } from "./sheet";
import { WhenFields } from "./when-fields";

/** What an organiser does with the times of the matches to come. */
export function TimesView({ onView }: { onView: (view: SheetView) => void }) {
  return (
    <List>
      <Row icon={Clock} title="Later" note="For a day that runs late" onPress={() => onView("later")} />
      <Row icon={CalendarClock} title="Plan them again" note="Who plays whom stays as it is" onPress={() => onView("again")} />
      <Row icon={Share2} title="Send them" note="A picture or text for the group" onPress={() => onView("send")} />
    </List>
  );
}

interface MovesOf {
  d: TournamentPage;
  onView: (view: SheetView) => void;
}

/** Saves new times, and goes on to telling the group. */
function useMoves({ d: { tournament: { id }, matches }, onView }: MovesOf) {
  const queries = useQueryClient();
  const { busy, send } = useSend();
  const move = (moves: MatchMove[]) => void send("times", () => rescheduleMatches(id, moves), ({ moved }, there) => {
    // At once: on a weak line the group would be sent the old ones.
    queries.setQueryData<TournamentPage | null>(tournamentKey(id), (was) => was && { ...was, matches: movedTo(was.matches, moves) });
    toast.success(`${matchCount(moved)} moved`);
    if (there) onView("send");
  });
  return { busy: busy !== null, ...useAsSent(matches, move) };
}

/** A day that runs late: what is marked in the list moves, and says to when. */
export function LaterView(of: MovesOf) {
  const { busy, matches, save } = useMoves(of);
  const it = useLater(matches);
  if (!it.rows.length) return ALL_BEGAN;
  return (
    <>
      {it.days.length > 1 ? <View style={{ marginHorizontal: -16 }}><Tabs items={it.days.map((day) => ({ value: day, label: day }))} value={it.day} onChange={it.chooseDay} /></View> : null}
      <Segmented label="Later or earlier" items={WAYS} value={it.way} onChange={it.setWay} />
      <Tiles items={AMOUNTS} value={it.amount} onChange={it.setAmount} />
      {it.amount === OTHER ? <Field autoFocus testID="later-minutes" label="Minutes" value={it.typed} onChangeText={it.type} keyboardType="number-pad" maxLength={3} returnKeyType="done" /> : null}
      {it.rows.length > 1 ? <T v="small" c="muted">Tap a match to move only that one and those after it.</T> : null}
      <List>{it.rows.map((m) => <Row key={m.id} testID={`from-${m.id}`} title={m.title} titleLines={0} note={m.note} chosen={m.moves} onPress={() => it.startFrom(m.id)} />)}</List>
      <Button testID="move-times" wide label={it.label ?? "Choose by how much"} disabled={!it.label} busy={busy} onPress={() => save(it.moves)} />
    </>
  );
}

/** All that is left planned again, as matches are planned when they are made. */
export function AgainView(of: MovesOf) {
  const { busy, matches, save } = useMoves(of);
  const left = daysToCome(matches).flat();
  const { when, choose } = useWhen(presentWhen(left, cupOf(of.d)));
  const { at, plan, missing } = toSend(when);
  if (!left.length) return ALL_BEGAN;
  return (
    <>
      <T c="muted">For all that have not begun. Who plays whom stays as it is.</T>
      <WhenFields value={when} onChange={choose} toPlan={toPlanAgain(left)} />
      <Button testID="plan-again" wide label={missing ?? `Move ${matchCount(left.length)}`} disabled={Boolean(missing)} busy={busy} onPress={() => { if (at) save(againMoves(left, at, plan)); }} />
    </>
  );
}
