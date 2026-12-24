import { useLocalSearchParams } from "expo-router";
import { CircleCheckBig, Gavel, Lock } from "lucide-react-native";
import { useRef, useState } from "react";
import { AccessibilityInfo, Keyboard } from "react-native";
import { toTournament } from "@/auction/entry";
import { useRegister } from "@/auction/register-data";
import { AuctionBones } from "@/auction/when-there";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { useKeptFresh } from "@/data/in-front";
import { LIVE_MS } from "@/data/matches";
import { useSending } from "@/data/use-sending";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Dock } from "@/ui/dock";
import { Field, type FieldRef } from "@/ui/field";
import { go } from "@/ui/go";
import { LeaveGuard } from "@/ui/leave-guard";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { NO_REGISTRATION, sendRegistration } from "~/components/auction/send-registration";
import { withoutContact } from "~/lib/auction/names";
import { MAX_REGISTRATION_NAME, MAX_REGISTRATION_NOTE } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { BATTING_HANDS, BOWLING_STYLES, PLAYING_ROLES } from "~/lib/player-profile";

/** Where a player puts their own name forward, by the link the organisers sent. Nobody signs in for it: an organiser decides. */
export default function RegisterPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // A link to another one begins anew.
  return <Register key={id} id={id} />;
}

function Register({ id }: { id: string }) {
  const { user } = useAuth();
  const query = useRegister(id);
  const { refresh } = useKeptFresh([[query, LIVE_MS]]);
  const { busy, there, once } = useSending(`register ${id}`);
  // Only what was typed: who is signed in may be known a moment later.
  const [typed, setTyped] = useState<Partial<typeof NO_REGISTRATION>>({});
  const [nameless, setNameless] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const nameField = useRef<FieldRef>(null);

  const { data: auction } = query;
  const toBoard = () => go(`/tournaments/${id}/auction`);
  if (!auction) {
    const state = loadState(query);
    return (
      <Screen>
        {state === "loading" ? <AuctionBones />
          : state === "failed" ? <CouldNotLoad what="the auction" error={query.error} onRetry={() => void query.refetch()} />
          : <Empty icon={Gavel} title="This tournament has no player auction" action="See the tournament" onAction={() => toTournament(id)} />}
      </Screen>
    );
  }
  if (sent) {
    return (
      <Screen>
        <Empty icon={CircleCheckBig} title="Your name is in" note={`The organisers of ${auction.name} decide. Name sent: ${sent}`} action="Follow the auction" onAction={toBoard} />
        <Button testID="register-another" look="soft" label="Register someone else" onPress={() => setSent(null)} style={{ alignSelf: "center" }} />
      </Screen>
    );
  }
  if (auction.over || !auction.open) {
    return (
      <Screen refresh={refresh}>
        {auction.over
          ? <Empty icon={Gavel} title="The auction is over" note={auction.name} action="See the squads" onAction={toBoard} />
          : <Empty icon={Lock} title="Registration is closed" note={`To be in the auction, ask the organiser of ${auction.name}.`} action="See the tournament" onAction={() => toTournament(id)} />}
      </Screen>
    );
  }

  const form = { ...NO_REGISTRATION, name: user?.user_metadata.full_name ?? "", ...typed };
  const name = withoutContact(form.name);
  const set = (key: keyof typeof form) => (value: string) => setTyped((was) => ({ ...was, [key]: value }));
  const send = async () => {
    setNameless(name.length < 2);
    if (name.length < 2) return nameField.current?.focus();
    Keyboard.dismiss();
    setProblem(null);
    const answer = await once("send", () => sendRegistration(id, form));
    // The second of two taps.
    if (!answer) return;
    if (!answer.ok) {
      // Who has left the page meanwhile would take it for sent.
      if (there.current) setProblem(answer.message);
      else toast.error("Your name is not in", { description: answer.message });
      // Closed meanwhile, the page says whom to ask.
      return void query.refetch();
    }
    play("sent");
    // The form is gone, and the button they were on: who cannot see that is told.
    if (there.current) AccessibilityInfo.announceForAccessibility("Your name is in");
    else toast.success("Your name is in");
    setSent(name);
    setTyped({ name: "" });
  };
  return (
    <>
      <Screen>
        <T v="heading" accessibilityRole="header">{auction.name}</T>
        <T c="muted">Put your name forward for the player auction. The organisers see what you enter here, and decide. Nothing else is collected: no phone number, no email and no account.</T>
        <Field ref={nameField} testID="register-name" label="Your name" value={form.name} onChangeText={set("name")} error={nameless && name.length < 2 ? "Enter your name" : null} maxLength={MAX_REGISTRATION_NAME} autoComplete="name" autoCapitalize="words" autoCorrect={false} returnKeyType="done" />
        <T v="small" c="muted">Leave out what you are not sure of.</T>
        <Choices label="Playing role" items={PLAYING_ROLES} value={form.role} onChange={set("role")} />
        <Choices label="Batting hand" items={BATTING_HANDS} value={form.batting_hand} onChange={set("batting_hand")} />
        <Choices label="Bowling style" items={BOWLING_STYLES} value={form.bowling_style} onChange={set("bowling_style")} />
        <Field testID="register-note" label="Note" hint="For example, which days you can play." value={form.note} onChangeText={set("note")} maxLength={MAX_REGISTRATION_NOTE} multiline submitBehavior="blurAndSubmit" returnKeyType="done" textAlignVertical="top" style={{ minHeight: 84 }} />
      </Screen>
      <Dock problem={problem}>
        <Button testID="register" wide label="Register" busy={busy !== null} onPress={() => void send()} />
      </Dock>
      <LeaveGuard changed={Object.values(typed).some(Boolean)} />
    </>
  );
}
