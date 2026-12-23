import { Redirect, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { LeaveGuard } from "@/clubs/leave-guard";
import { useMaking } from "@/data/use-making";
import { newForm, problemOf, asFormData, fieldsOf, type TournamentForm } from "@/tournaments/form";
import { TournamentFields } from "@/tournaments/tournament-form";
import { Button } from "@/ui/button";
import { Screen } from "@/ui/screen";
import { T } from "@/ui/text";
import { createTournament, updateTournament } from "~/app/tournaments/actions";
import { useAuth } from "~/lib/auth";
import { useUserManagedClubsQuery } from "~/lib/hooks/useMatchQueries";
import { todayLocalDateInput } from "~/lib/local-datetime";

/** A name is all it needs: teams and matches come on its own page. From a club (`?clubId=`), it is that club's. */
export default function NewTournament() {
  const { user, loading } = useAuth();
  const { clubId = "" } = useLocalSearchParams<{ clubId?: string }>();
  const { data: clubs } = useUserManagedClubsQuery(user?.id, clubId);
  const { busy, made, make } = useMaking("tournament");
  const [first] = useState(() => newForm(todayLocalDateInput(), clubId));
  const [form, setForm] = useState(first);
  if (!loading && !user) return <Redirect href="/sign-in" />;
  const problem = problemOf(form);
  const club = clubs?.find((c) => c.id === form.clubId);
  const changed = (Object.keys(form) as (keyof TournamentForm)[]).some((k) => form[k] !== first[k]);
  const send = () => {
    const fields = fieldsOf(form);
    void make({
      name: form.name.trim(),
      words: fields,
      ask: (requestId) => createTournament(asFormData({ ...fields, request_id: requestId })),
      finish: async (id, corrected) => (corrected ? (await updateTournament(id, asFormData(fields))).error : null),
    });
  };
  return (
    <Screen>
      {club ? <T v="small" c="muted">For {club.name}</T> : null}
      <TournamentFields form={form} onChange={(part) => setForm((f) => ({ ...f, ...part }))} problem={problem} clubs={clubs} />
      <Button testID="create-tournament" wide label={problem?.words ?? "Make the tournament"} disabled={problem !== null} busy={busy} onPress={send} />
      <LeaveGuard changed={changed && !made} />
    </Screen>
  );
}
