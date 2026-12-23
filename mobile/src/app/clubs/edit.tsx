import { useQueryClient } from "@tanstack/react-query";
import { router, Stack, useIsFocused, useLocalSearchParams } from "expo-router";
import { Lock, Shield } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Keyboard } from "react-native";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { ClubFields, saveClub, useClubForm } from "@/clubs/club-form";
import { CrestPhoto } from "@/clubs/crest-photo";
import { LeaveGuard } from "@/clubs/leave-guard";
import { useClub, useClubViewer, type Club } from "@/data/club";
import { Button } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { Bone, Empty } from "@/ui/states";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

export default function EditClub() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const viewer = useClubViewer(id);
  return (
    <Detail query={useClub(id)} what="club" icon={Shield}>
      {(d) => (viewer === undefined ? <Bone height={320} /> : viewer?.isAdmin && d !== "private" ? <Form club={d.club} /> : <Empty icon={Lock} title="Only its admins can change a club" />)}
    </Detail>
  );
}

function Form({ club }: { club: Club }) {
  const queries = useQueryClient();
  const form = useClubForm(club);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const save = async () => {
    Keyboard.dismiss();
    setBusy(true);
    const problem = await saveClub(club.id, form, club.social_links).catch(() => NETWORK_ERROR_MESSAGE);
    setBusy(false);
    if (problem) return void toast.error(problem);
    play("sent");
    toast.success("Saved");
    // Its name stands in the lists of clubs one runs or is in as well, and those are kept for minutes.
    for (const area of ["app", "userManagedClubs", "myClubs", "matchWizardData", "matchWizardScope"]) void queries.invalidateQueries({ queryKey: [area] });
    setSaved(true);
  };
  // Not while another page lies over this one: that would be the one to go.
  const inFront = useIsFocused();
  useEffect(() => {
    if (saved && inFront) router.back();
  }, [saved, inFront]);
  const ready = form.changed && form.now.name.trim().length > 1 && !Object.keys(form.problems).length;
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <Button testID="save-club" size="sm" label="Save" busy={busy} disabled={!ready} onPress={() => void save()} /> }} />
      <CrestPhoto of={{ kind: "club", id: club.id }} name={form.now.name || club.name} short={form.now.short} url={club.logo_url} />
      <ClubFields form={form} more />
      <LeaveGuard changed={form.changed && !saved} />
    </>
  );
}
