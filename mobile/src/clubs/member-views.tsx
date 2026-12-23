import { Link2, MailX, Send, ShieldCheck, UserMinus, UserRound } from "lucide-react-native";
import { useState } from "react";
import { Share } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { useClubMembers } from "@/data/club";
import { useAct } from "@/data/use-act";
import { Button } from "@/ui/button";
import { Field, SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import type { MemberRow } from "~/app/clubs/[id]/club-view";
import { inviteClubMember, removeMember, revokeClubInvite, updateMemberRole } from "~/app/clubs/actions";
import type { ClubViewerInfo } from "~/app/clubs/club-viewer";
import { useAuth } from "~/lib/auth";
import { textHas } from "~/lib/utils";
import { clubLinkText, inMemberOrder, inviteText, memberActs, membersAsked } from "./club";
import type { ViewProps } from "./club-sheet";
import { MemberRows } from "./member-rows";

/** Who the message says it is from. */
function useMyName(): string | null {
  const name = useAuth().user?.user_metadata?.full_name;
  return typeof name === "string" ? name : null;
}

/** By the club's link, which anybody can open and join with, or by email. */
export function Invite({ d: { club } }: ViewProps) {
  const name = useMyName();
  const { act, busy } = useAct();
  const [email, setEmail] = useState("");
  const [done, setDone] = useState<{ words: string; send: string | null } | null>(null);
  const open = club.is_public !== false;
  const share = (message: string) => void Share.share({ message }).catch(() => undefined);
  const invite = () => act(async () => {
    const answer = await inviteClubMember(club.id, email);
    if (!("error" in answer)) {
      setDone({ words: answer.message, send: answer.shareEmail });
      setEmail("");
    }
    return "error" in answer ? answer : null;
  });
  return (
    <>
      {open ? <List><Row testID="share-link" icon={Link2} title="Share the club's link" note="Who opens it can join" onPress={() => share(clubLinkText(club, SITE_URL))} /></List> : null}
      <Field
        testID="invite-email" label={open ? "Or by email" : "Email"} value={email} onChangeText={(v) => { setEmail(v); setDone(null); }} placeholder="name@example.com"
        keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="send" onSubmitEditing={() => { if (email.trim()) void invite(); }}
      />
      {done ? (
        <>
          <T accessibilityLiveRegion="polite">{done.words}</T>
          {done.send ? <Button testID="send-invite" wide icon={Send} label="Send the message" onPress={() => share(inviteText(name, club, done.send!, SITE_URL))} /> : null}
        </>
      ) : <Button testID="invite" wide label="Invite" busy={busy} disabled={!email.trim()} onPress={() => void invite()} />}
    </>
  );
}

export type Invited = ClubViewerInfo["invites"][number];

/** An invitation nobody has signed in with yet. */
export function Invitation({ d: { club }, invite, onClose }: ViewProps & { invite: Invited }) {
  const name = useMyName();
  const { act, busy } = useAct();
  return (
    <List>
      <Row testID="send-again" icon={Send} title="Send the message again" onPress={() => void Share.share({ message: inviteText(name, club, invite.email, SITE_URL) }).then(onClose, onClose)} />
      <Row testID="take-back" icon={MailX} danger title="Take the invitation back" note="Their email no longer lets them in" disabled={busy} onPress={() => void act(() => revokeClubInvite(club.id, invite.id), "The invitation is taken back").then((done) => done && onClose())} />
    </List>
  );
}

/** More people than one reads through: looked for by name. Who runs the club is given everybody, others the first few hundred. */
export function FindMember({ d: { club }, viewer, onView, onClose }: ViewProps) {
  const query = useClubMembers(club.id, membersAsked(viewer, 1000));
  const [typed, setTyped] = useState("");
  const q = typed.trim();
  const people = inMemberOrder(query.data?.members ?? []).filter((m) => !q || textHas(m.user?.full_name, q));
  return (
    <>
      <SearchField value={typed} onChange={setTyped} placeholder="Name" autoFocus />
      {!query.data ? (loadState(query) === "loading" ? <Bone height={280} round={radius.lg} /> : <CouldNotLoad what="the members" error={query.error} onRetry={() => void query.refetch()} />)
        : people.length ? <MemberRows members={people.slice(0, 40)} viewer={viewer} onMore={(member) => onView({ at: "member", member })} onLeave={onClose} />
        : <T c="muted" center>{`Nobody in ${club.name} is called "${q}".`}</T>}
      {people.length > 40 ? <T v="small" c="muted" center>There are more. Type more of the name.</T> : null}
    </>
  );
}

/** What this person may do about a member. */
export function MemberMenu({ d: { club }, viewer, member, onView, onClose }: ViewProps & { member: MemberRow }) {
  const { user } = useAuth();
  const { act, busy } = useAct();
  const name = member.user?.full_name ?? "They";
  const make = (role: "admin" | "member") => void act(() => updateMemberRole(club.id, member.id, role), role === "admin" ? `${name} is an admin now` : `${name} is a member now`).then((done) => done && onClose());
  const acts = memberActs(viewer, member, user?.id);
  return (
    <List>
      {acts.includes("admin") ? <Row icon={ShieldCheck} title="Make them an admin" note="Admins manage the club's teams, tournaments and members" disabled={busy} onPress={() => make("admin")} /> : null}
      {acts.includes("member") ? <Row icon={UserRound} title="Make them a member" note="They stay in the club, but no longer manage it" disabled={busy} onPress={() => make("member")} /> : null}
      {acts.includes("remove") ? <Row icon={UserMinus} danger title="Remove from the club" disabled={busy} onPress={() => onView({ at: "drop-member", member })} /> : null}
    </List>
  );
}

export function DropMember({ d: { club }, member, onClose }: ViewProps & { member: MemberRow }) {
  const { act, busy } = useAct();
  const name = member.user?.full_name ?? "They";
  return (
    <>
      <Button testID="remove-member" wide look="danger" label="Remove from the club" busy={busy} onPress={() => void act(() => removeMember(club.id, member.id), `${name} is no longer in the club`).then((done) => done && onClose())} />
      <Button wide look="ghost" label="Keep them" onPress={onClose} />
    </>
  );
}
