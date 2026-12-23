import { LogIn } from "lucide-react-native";
import { Keyboard } from "react-native";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { clubFields } from "@/clubs/club";
import { ClubFields, formDataOf, saveClub, useClubForm } from "@/clubs/club-form";
import { LeaveGuard } from "@/clubs/leave-guard";
import { useMaking } from "@/data/use-making";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { Screen } from "@/ui/screen";
import { Empty } from "@/ui/states";
import { createClub } from "~/app/clubs/actions";
import { useAuth } from "~/lib/auth";

export default function NewClub() {
  const { user, loading } = useAuth();
  if (!user) return loading ? null : <Empty icon={LogIn} title="Sign in to make a club" note="It is yours to run then, with whom you like." action="Sign in" onAction={() => go("/sign-in")} />;
  return <Form />;
}

function Form() {
  const form = useClubForm();
  const { busy, made, make } = useMaking("club");
  const send = () => {
    Keyboard.dismiss();
    const fields = clubFields(form.now);
    const name = form.now.name.trim();
    void make({
      name,
      words: fields,
      ask: (requestId) => createClub(formDataOf({ ...fields, request_id: requestId })),
      // What a new club is not made with (the year, the links) is saved after.
      finish: async (id, corrected) => {
        const rest = { ...form.changes, fields: corrected || Boolean(form.now.founded.trim()) };
        const problem = await saveClub(id, { now: form.now, changes: rest }, null);
        play("sent");
        if (!problem) toast.success(`${name} is there`);
        return problem;
      },
    });
  };
  const ready = form.now.name.trim().length > 1 && !Object.keys(form.problems).length;
  return (
    <Screen>
      <ClubFields form={form} focus />
      <Button testID="make-club" wide label="Make the club" busy={busy} disabled={!ready} onPress={send} />
      <LeaveGuard changed={form.changed && !made} />
    </Screen>
  );
}
