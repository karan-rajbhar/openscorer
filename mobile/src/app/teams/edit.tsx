import { useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Lock, UsersRound } from "lucide-react-native";
import { useRef, useState } from "react";
import { Keyboard } from "react-native";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { CrestPhoto } from "@/clubs/crest-photo";
import { useTeam, useTeamViewer, type Team } from "@/data/team";
import { TeamColours } from "@/teams/team-colours";
import { Button } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { Field, type FieldRef } from "@/ui/field";
import { useBackOnce } from "@/ui/go";
import { LeaveGuard } from "@/ui/leave-guard";
import { Bone, Empty } from "@/ui/states";
import { updateTeam } from "~/app/teams/actions";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

export default function EditTeam() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const viewer = useTeamViewer(id);
  return (
    <Detail query={useTeam(id)} what="team" icon={UsersRound}>
      {({ team }) => (viewer === undefined ? <Bone height={320} /> : viewer.manages ? <Form team={team} /> : <Empty icon={Lock} title="Only who runs the team can change it" note="Its maker, captain and vice-captain, or an admin of its club." />)}
    </Detail>
  );
}

function Form({ team }: { team: Team }) {
  const queries = useQueryClient();
  const before = { name: team.name, short: team.short_name ?? "", about: team.description ?? "", primary: team.primary_color, secondary: team.secondary_color };
  // Only what was changed here: all of it is saved, and the rest must be as
  // it is by then, not as it was when the page opened.
  const [typed, setTyped] = useState<Partial<typeof before>>({});
  const now = { ...before, ...typed };
  const set = (key: "name" | "short" | "about") => (value: string) => setTyped((v) => ({ ...v, [key]: value }));
  const changed = (["name", "short", "about"] as const).some((k) => now[k].trim() !== before[k]) || now.primary !== before.primary || now.secondary !== before.secondary;
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const short = useRef<FieldRef>(null);
  const save = async () => {
    Keyboard.dismiss();
    setBusy(true);
    const { error } = await updateTeam(team.id, { name: now.name, shortName: now.short, description: now.about, primaryColor: typed.primary, secondaryColor: typed.secondary }).catch(() => ({ error: NETWORK_ERROR_MESSAGE }));
    setBusy(false);
    if (error) return void toast.error(error);
    play("sent");
    toast.success("Saved");
    // Its matches name it too, and so does what a new match is set up from.
    for (const area of ["app", "matches", "matchWizardData", "matchWizardScope"]) void queries.invalidateQueries({ queryKey: [area] });
    setSaved(true);
  };
  useBackOnce(saved);
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <Button testID="save-team" size="sm" label="Save" busy={busy} disabled={!changed || !now.name.trim()} onPress={() => void save()} /> }} />
      <CrestPhoto of={{ kind: "team", id: team.id }} name={now.name || team.name} short={now.short} url={team.logo_url} />
      <Field testID="team-name" label="Name" value={now.name} onChangeText={set("name")} maxLength={60} autoCapitalize="words" autoCorrect={false} hint="Scorecards and fixtures show the new one" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => short.current?.focus()} />
      {/* An older team may have a longer one. */}
      <Field ref={short} testID="team-short" label="Short name" value={now.short} onChangeText={set("short")} maxLength={Math.max(5, before.short.length)} autoCapitalize="characters" autoCorrect={false} hint="For the scoreboard, up to 5 letters" returnKeyType="done" />
      <Field testID="team-about" label="About the team" value={now.about} onChangeText={set("about")} maxLength={2000} multiline textAlignVertical="top" style={{ minHeight: 96 }} />
      <TeamColours was={before} now={now} onChange={(c) => setTyped((v) => ({ ...v, ...c }))} />
      <LeaveGuard changed={changed && !saved} />
    </>
  );
}
