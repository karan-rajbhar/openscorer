import { Redirect, router, useLocalSearchParams, type Href } from "expo-router";
import { useState } from "react";
import { newForm, problemOf, asFormData, fieldsOf } from "@/tournaments/form";
import { useSend } from "@/tournaments/send";
import { TournamentFields } from "@/tournaments/tournament-form";
import { Button } from "@/ui/button";
import { Screen } from "@/ui/screen";
import { T } from "@/ui/text";
import { createTournament } from "~/app/tournaments/actions";
import { useAuth } from "~/lib/auth";
import { useUserManagedClubsQuery } from "~/lib/hooks/useMatchQueries";
import { todayLocalDateInput } from "~/lib/local-datetime";

/** A name is all it needs: teams and matches come on its own page. From a club (`?clubId=`), it is that club's. */
export default function NewTournament() {
  const { user, loading } = useAuth();
  const { clubId = "" } = useLocalSearchParams<{ clubId?: string }>();
  const { data: clubs } = useUserManagedClubsQuery(user?.id, clubId);
  const { busy, send } = useSend();
  const [form, setForm] = useState(() => newForm(todayLocalDateInput(), clubId));
  if (!loading && !user) return <Redirect href="/sign-in" />;
  const problem = problemOf(form);
  const club = clubs?.find((c) => c.id === form.clubId);
  // The server answers with its page on the site; here that opens with what is to be done next.
  const made = (answer: object) => {
    const page = (answer as { redirect?: string }).redirect?.split("?")[0];
    if (page) router.replace(page as Href);
    else router.back();
  };
  return (
    <Screen>
      {club ? <T v="small" c="muted">For {club.name}</T> : null}
      <TournamentFields form={form} onChange={(part) => setForm((f) => ({ ...f, ...part }))} problem={problem} clubs={clubs} />
      <Button testID="create-tournament" wide label={problem?.words ?? "Make the tournament"} disabled={problem !== null} busy={busy !== null} onPress={() => void send("create", () => createTournament(asFormData(fieldsOf(form))) as Promise<object>, made)} />
    </Screen>
  );
}
