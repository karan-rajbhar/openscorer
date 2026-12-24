import { useLocalSearchParams } from "expo-router";
import { ChevronDown, LogIn } from "lucide-react-native";
import { useRef, useState } from "react";
import { Keyboard } from "react-native";
import { play } from "@/bridge/haptics";
import { noteRuns } from "@/claims/kept";
import { useMyTeams } from "@/data/team";
import { useMaking } from "@/data/use-making";
import { correctTeam, makeTeam } from "@/teams/make-team";
import { NO_COLOURS, type Colours } from "@/teams/team";
import { TeamColours } from "@/teams/team-colours";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Field, type FieldRef } from "@/ui/field";
import { go } from "@/ui/go";
import { LeaveGuard } from "@/ui/leave-guard";
import { List, SwitchRow } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Empty } from "@/ui/states";
import { useAuth } from "~/lib/auth";
import { useUserManagedClubsQuery } from "~/lib/hooks/useMatchQueries";
import { distinctShortName } from "~/lib/utils";

export default function NewTeam() {
  const { user, loading } = useAuth();
  if (!user) return loading ? null : <Empty icon={LogIn} title="Sign in to make a team" note="You choose who plays in it, and who runs it with you." action="Sign in" onAction={() => go("/sign-in")} />;
  return <Form uid={user.id} />;
}

function Form({ uid }: { uid: string }) {
  const { clubId = "" } = useLocalSearchParams<{ clubId?: string }>();
  const clubs = useUserManagedClubsQuery(uid).data ?? [];
  const mine = useMyTeams().data ?? [];
  const [name, setName] = useState("");
  const [typedShort, setShort] = useState<string | null>(null);
  const [pickedClub, setClub] = useState(clubId);
  const [playing, setPlaying] = useState(true);
  /** Null: not asked for yet. */
  const [colours, setColours] = useState<Colours | null>(null);
  const { busy, made, make } = useMaking("team");
  const shortField = useRef<FieldRef>(null);
  // Two teams of one short name cannot be told apart on a scoreboard.
  const short = typedShort ?? distinctShortName(name, mine.map((t) => t.short_name));
  const club = clubs.find((c) => c.id === pickedClub);
  const send = () => {
    Keyboard.dismiss();
    const team = { name: name.trim(), short: short.toUpperCase(), clubId: club?.id, playing, ...colours };
    void make({
      name: team.name,
      // Not the short name the app chose: that keeps clear of the teams there
      // are, and after a lost answer this one may be among them.
      words: { ...team, short: typedShort },
      ask: (requestId) => makeTeam(team, requestId),
      finish: async (id, corrected) => {
        play("sent");
        noteRuns(uid);
        return corrected ? correctTeam(id, team, uid) : null;
      },
      // Who plays comes next.
      tab: "squad",
    });
  };
  return (
    <Screen>
      <Field testID="team-name" label="Name" value={name} onChangeText={setName} maxLength={60} autoFocus autoCapitalize="words" autoCorrect={false} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => shortField.current?.focus()} />
      <Field ref={shortField} testID="team-short" label="Short name" value={short} onChangeText={setShort} maxLength={5} autoCapitalize="characters" autoCorrect={false} hint="For the scoreboard, up to 5 letters" returnKeyType="done" />
      {clubs.length ? <Choices label="Club" items={clubs.map((c) => [c.id, c.name] as const)} value={club?.id ?? ""} onChange={setClub} /> : null}
      <List><SwitchRow testID="team-playing" title="I play in it" note="You are its captain, until you choose another" on={playing} onToggle={() => setPlaying(!playing)} /></List>
      {colours ? <TeamColours was={NO_COLOURS} now={colours} onChange={(c) => setColours({ ...colours, ...c })} />
        : <Button testID="team-more" look="ghost" icon={ChevronDown} label="Team colours" onPress={() => setColours(NO_COLOURS)} />}
      <Button testID="make-team" wide label="Make the team" busy={busy} disabled={!name.trim()} onPress={send} />
      <LeaveGuard changed={Boolean(name.trim()) && !made} />
    </Screen>
  );
}
