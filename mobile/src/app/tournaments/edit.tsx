import { Stack, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router";
import { Trophy } from "lucide-react-native";
import { useState } from "react";
import { Keyboard } from "react-native";
import { toast } from "@/bridge/toast";
import { useKeptFresh } from "@/data/in-front";
import { LIVE_MS } from "@/data/matches";
import { useTournamentPage, useTournamentViewer, type TournamentPage } from "@/data/tournament";
import { asFormData, fieldsOf, formOfTournament, problemOf, type TournamentForm } from "@/tournaments/form";
import { useSend } from "@/tournaments/send";
import { TournamentFields } from "@/tournaments/tournament-form";
import { Button } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { useBackOnce } from "@/ui/go";
import { Sheet } from "@/ui/sheet";
import { updateTournament } from "~/app/tournaments/actions";

export default function EditTournament() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useTournamentPage(id);
  // All of the form is saved: what others changed has to be in it.
  useKeptFresh([[query, LIVE_MS]]);
  return <Detail query={query} what="tournament" icon={Trophy}>{(d) => <Form key={d.tournament.id} tournament={d.tournament} />}</Detail>;
}

function Form({ tournament: t }: { tournament: TournamentPage["tournament"] }) {
  const navigation = useNavigation();
  const { seasons } = useTournamentViewer(t.id);
  const { busy, send } = useSend();
  // Only what was changed here: all of it is saved, and the rest must be as it is by then.
  const [typed, setTyped] = useState<Partial<TournamentForm>>({});
  const [saved, setSaved] = useState(false);
  const before = formOfTournament(t);
  const form = { ...before, ...typed };
  const changed = (Object.keys(typed) as (keyof TournamentForm)[]).some((k) => form[k] !== before[k]);
  const problem = problemOf(form);
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  usePreventRemove(changed && !saved, ({ data }) => setLeaving(() => () => navigation.dispatch(data.action)));
  useBackOnce(saved);
  const save = () => {
    Keyboard.dismiss();
    void send("save", () => updateTournament(t.id, asFormData(fieldsOf(form))), () => { toast.success("Saved"); setSaved(true); });
  };
  return (
    <>
      {/* In the bar, so that it is in sight whatever was changed. */}
      <Stack.Screen options={{ headerRight: () => <Button testID="save-tournament" size="sm" label="Save" busy={busy !== null} disabled={!changed || problem !== null} onPress={save} /> }} />
      <TournamentFields all form={form} onChange={(part) => setTyped((v) => ({ ...v, ...part }))} problem={problem} seasons={seasons} />
      <Sheet open={leaving !== null} onClose={() => setLeaving(null)} title="Leave without saving?" note="What you changed here will be lost.">
        <Button wide label="Keep editing" onPress={() => setLeaving(null)} />
        <Button wide look="danger" label="Leave" onPress={() => { const leave = leaving; setLeaving(null); leave?.(); }} />
      </Sheet>
    </>
  );
}
