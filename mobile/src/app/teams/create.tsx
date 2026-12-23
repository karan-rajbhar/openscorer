import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { LogIn } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Keyboard } from "react-native";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { LeaveGuard } from "@/clubs/leave-guard";
import { useMyTeams } from "@/data/team";
import { makeTeam } from "@/teams/make-team";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Field, type FieldRef } from "@/ui/field";
import { go } from "@/ui/go";
import { List, SwitchRow } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Empty } from "@/ui/states";
import { useAuth } from "~/lib/auth";
import { useUserManagedClubsQuery } from "~/lib/hooks/useMatchQueries";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { distinctShortName } from "~/lib/utils";

export default function NewTeam() {
  const { user, loading } = useAuth();
  if (!user) return loading ? null : <Empty icon={LogIn} title="Sign in to make a team" note="You choose who plays in it, and who runs it with you." action="Sign in" onAction={() => go("/sign-in")} />;
  return <Form uid={user.id} />;
}

function Form({ uid }: { uid: string }) {
  const { clubId = "" } = useLocalSearchParams<{ clubId?: string }>();
  const queries = useQueryClient();
  const clubs = useUserManagedClubsQuery(uid).data ?? [];
  const mine = useMyTeams().data ?? [];
  const [name, setName] = useState("");
  const [typedShort, setShort] = useState<string | null>(null);
  const [pickedClub, setClub] = useState(clubId);
  const [playing, setPlaying] = useState(true);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<string | null>(null);
  const shortField = useRef<FieldRef>(null);
  // Two teams of one short name cannot be told apart on a scoreboard.
  const short = typedShort ?? distinctShortName(name, mine.map((t) => t.short_name));
  const club = clubs.find((c) => c.id === pickedClub);
  const make = async () => {
    Keyboard.dismiss();
    setBusy(true);
    const made = await makeTeam({ name, short: short.toUpperCase(), clubId: club?.id, playing }).catch(() => ({ error: NETWORK_ERROR_MESSAGE }));
    setBusy(false);
    if (made.error !== undefined) return void toast.error(made.error);
    play("sent");
    void queries.invalidateQueries({ queryKey: ["app"] });
    setPage(made.page);
  };
  // Once the page knows that nothing is lost by leaving it. Who plays comes next.
  useEffect(() => {
    if (page) router.replace(`${page}?tab=squad` as Href);
  }, [page]);
  return (
    <Screen>
      <Field testID="team-name" label="Name" value={name} onChangeText={setName} maxLength={60} autoFocus autoCapitalize="words" autoCorrect={false} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => shortField.current?.focus()} />
      <Field ref={shortField} testID="team-short" label="Short name" value={short} onChangeText={setShort} maxLength={5} autoCapitalize="characters" autoCorrect={false} hint="For the scoreboard, up to 5 letters" returnKeyType="done" />
      {clubs.length ? <Choices label="Club" items={clubs.map((c) => [c.id, c.name] as const)} value={club?.id ?? ""} onChange={setClub} /> : null}
      <List><SwitchRow testID="team-playing" title="I play in it" note="You are its captain, until you choose another" on={playing} onToggle={() => setPlaying(!playing)} /></List>
      <Button testID="make-team" wide label="Make the team" busy={busy} disabled={!name.trim()} onPress={() => void make()} />
      <LeaveGuard changed={Boolean(name.trim()) && !page} />
    </Screen>
  );
}
