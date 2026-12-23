import { useQueryClient } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { LogIn } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Keyboard } from "react-native";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { clubFields } from "@/clubs/club";
import { ClubFields, formDataOf, saveClub, useClubForm } from "@/clubs/club-form";
import { LeaveGuard } from "@/clubs/leave-guard";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { Screen } from "@/ui/screen";
import { Empty } from "@/ui/states";
import { createClub } from "~/app/clubs/actions";
import { useAuth } from "~/lib/auth";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

export default function NewClub() {
  const { user, loading } = useAuth();
  if (!user) return loading ? null : <Empty icon={LogIn} title="Sign in to make a club" note="It is yours to run then, with whom you like." action="Sign in" onAction={() => go("/sign-in")} />;
  return <Form />;
}

function Form() {
  const queries = useQueryClient();
  const form = useClubForm();
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<string | null>(null);
  const make = async () => {
    Keyboard.dismiss();
    setBusy(true);
    const answer = (await createClub(formDataOf(clubFields(form.now))).catch(() => ({ error: NETWORK_ERROR_MESSAGE }))) as { error?: string; redirect?: string };
    if (!answer.redirect) {
      setBusy(false);
      return void toast.error(answer.error ?? "The club could not be made. Try again.");
    }
    // What a new club is not made with (the year, the links, who sees it) is
    // saved after. The club is there by now, whatever comes of that.
    const rest = { ...form.changes, fields: Boolean(form.now.founded.trim()) };
    const problem = await saveClub(answer.redirect.split("/").pop()!, { now: form.now, changes: rest }, null).catch(() => NETWORK_ERROR_MESSAGE);
    play("sent");
    if (problem) toast.error(`The club is there, but not all of it was saved. ${problem}`);
    else toast.success(`${form.now.name.trim()} is there`);
    void queries.invalidateQueries({ queryKey: ["app"] });
    setPage(answer.redirect);
  };
  // Once the page knows that nothing is lost by leaving it.
  useEffect(() => {
    if (page) router.replace(page as Href);
  }, [page]);
  const ready = form.now.name.trim().length > 1 && !Object.keys(form.problems).length;
  return (
    <Screen>
      <ClubFields form={form} focus />
      <Button testID="make-club" wide label="Make the club" busy={busy} disabled={!ready} onPress={() => void make()} />
      <LeaveGuard changed={form.changed && !page} />
    </Screen>
  );
}
