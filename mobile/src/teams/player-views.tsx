import { useQueryClient } from "@tanstack/react-query";
import { Mail, Pencil, Send, UserMinus, Users, UsersRound } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Share } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { useSendLink } from "@/claims/use-send-link";
import type { SquadPlayer } from "@/data/team";
import { useAct } from "@/data/use-act";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Field } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { removePlayerFromTeam, setPlayerClaimEmail, updatePlayerRole } from "~/app/teams/actions";
import { useAuth } from "~/lib/auth";
import { correctName } from "~/lib/correct-name";
import { formatPlayerRole } from "~/lib/cricket";
import { sidePath } from "~/lib/claims/words";
import { guestNote } from "~/lib/squad-claims";
import { NameForm } from "./name-form";
import { claimText, SQUAD_ROLES } from "./team";
import type { ViewProps } from "./team-sheet";

type OfPlayer = ViewProps & { player: SquadPlayer };

export const nameOf = (p: SquadPlayer) => p.user?.full_name ?? "Player";

/** What may be done about somebody in the squad. */
export function PlayerMenu({ d: { team }, viewer, player, onView, onClose }: OfPlayer) {
  const colors = useColors();
  const { act, busy } = useAct();
  const { sending, note, send } = useSendLink(player.user_id);
  const name = nameOf(player);
  const from = viewer.guests?.[player.user_id];
  // Only the team they are from says who they are.
  const claim = from ? undefined : viewer.claims[player.user_id];
  const now = player.role_in_team || "player";
  const make = (role: string) => act(() => updatePlayerRole(team.id, player.user_id, role), role === "player" ? `${name} is a regular player` : `${name} is ${formatPlayerRole(role).toLowerCase()}`).then((done) => done && onClose());
  return (
    <>
      {/* A tap on the role they have takes it back. */}
      <Choices label="Role" items={SQUAD_ROLES} value={now} onChange={(role) => { if (!busy && (role || "player") !== now) void make(role || "player"); }} />
      <List>
        {from ? <Row testID="from-team" icon={UsersRound} title={`From ${from.name}`} note={guestNote(from)} noteLines={3} onPress={() => { onClose(); go(sidePath(from)); }} /> : null}
        {claim ? <Row testID="send-link" icon={Send} title={note ? "Send it" : "Send their link"} note={note ?? `Whoever opens it and signs in is ${name}`} noteLines={5} disabled={sending} end={sending ? <ActivityIndicator color={colors.brand} /> : undefined} onPress={() => void send(team.id).then((sent) => sent && onClose())} /> : null}
        {claim ? <Row testID="claim" icon={Mail} title={claim.state === "invited" ? "Change or take back the invitation" : "Invite them by email"} note={claim.state === "invited" ? claim.maskedEmail : "If you know the Google email they sign in with"} onPress={() => onView({ at: "claim", player })} /> : null}
        {claim ? <Row testID="correct-name" icon={Pencil} title="Correct the name" note="If it was misspelt" onPress={() => onView({ at: "name", player })} /> : null}
        {claim?.state === "placeholder" ? <Row testID="merge" icon={Users} title="Same person as someone else" note="Puts their two profiles together" onPress={() => onView({ at: "merge", from: { id: player.user_id, name } })} /> : null}
        <Row testID="remove-player" icon={UserMinus} danger title="Remove from the squad" onPress={() => onView({ at: "drop-player", player })} />
      </List>
    </>
  );
}

export function CorrectName({ d: { team }, player, onClose }: OfPlayer) {
  const queries = useQueryClient();
  const { act, busy } = useAct();
  const name = nameOf(player);
  const save = (to: string) => act(async () => {
    const answer = await correctName(team.id, player.user_id, to);
    // They may play in the match that lies open under this page.
    for (const list of ["matchDetail", "matchBallLog"]) void queries.invalidateQueries({ queryKey: [list] });
    return answer;
  }, `${name} is now ${to}`).then((done) => done && onClose());
  return <NameForm name={name} busy={busy} onSave={(to) => void save(to)} onKeep={onClose} />;
}

export function DropPlayer({ d: { team }, player, onClose }: OfPlayer) {
  const { act, busy } = useAct();
  return (
    <>
      <Button testID="drop-player" wide look="danger" label="Remove from the squad" busy={busy} onPress={() => void act(() => removePlayerFromTeam(team.id, player.user_id), `${nameOf(player)} is no longer in the squad`).then((done) => done && onClose())} />
      <Button wide look="ghost" label="Keep them" onPress={onClose} />
    </>
  );
}

/** The email they sign in with, for a player added by name. No email is sent: the message goes from this phone. */
export function ClaimProfile({ d: { team }, viewer, player, onClose }: OfPlayer) {
  const { user } = useAuth();
  const { act, busy } = useAct();
  const [email, setEmail] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const name = nameOf(player);
  const invited = viewer.claims[player.user_id]?.state === "invited";
  const save = (to: string | null) => act(async () => {
    const answer = await setPlayerClaimEmail(team.id, player.user_id, to);
    if (answer.error === null) { setSaved(answer.shareEmail); setEmail(""); }
    return answer;
  }, to ? undefined : "The invitation is taken back").then((done) => done && !to && onClose());
  const me = typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null;
  if (saved) {
    return (
      <>
        <T accessibilityLiveRegion="polite">{`${name} can sign in with ${saved} now. Tell them: no email is sent from here.`}</T>
        <Button testID="send-claim" wide icon={Send} label="Send the message" onPress={() => void Share.share({ message: claimText(me, team, saved, SITE_URL) }).catch(() => undefined)} />
      </>
    );
  }
  return (
    <>
      <Field
        testID="claim-email" label="Their Google email" value={email} onChangeText={setEmail} placeholder="name@gmail.com"
        keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="done" onSubmitEditing={() => { if (email.trim()) void save(email); }}
      />
      <Button testID="save-claim" wide label={invited ? "Change the email" : "Save the email"} busy={busy} disabled={!email.trim()} onPress={() => void save(email)} />
      {invited ? <Button testID="drop-claim" wide look="ghost" label="Take the invitation back" disabled={busy} onPress={() => void save(null)} /> : null}
    </>
  );
}
