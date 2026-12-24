import { Mail, UserMinus, UserPlus } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Keyboard, Share, View } from "react-native";
import { toast } from "@/bridge/toast";
import { useFoundPeople, useStreamers } from "@/data/streams";
import { useAct } from "@/data/use-act";
import { Ask } from "@/scoring/ask";
import { InvitedStreamers } from "@/scoring/invited-scorers";
import { typedIs } from "@/scoring/people";
import { Avatar } from "@/ui/avatar";
import { IconButton } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { addMatchStreamer, inviteMatchStreamer, removeMatchStreamer } from "~/app/matches/streamers";
import { useAuth } from "~/lib/auth";
import { streamerInviteMessage } from "~/lib/invite-message";

export const STREAMERS = { title: "Run the graphics", note: "They choose what the stream shows, and cannot score" };

/** Who runs the graphics of a match's stream besides its scorers, and somebody more. */
export function Streamers({ matchId }: { matchId: string }) {
  const colors = useColors();
  const { user } = useAuth();
  const { act, busy, what } = useAct();
  const [typed, setTyped] = useState("");
  const [name, setName] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const is = typedIs(typed);
  useEffect(() => {
    const t = setTimeout(() => setName(is === "a name" ? typed.trim() : ""), 250);
    return () => clearTimeout(t);
  }, [typed, is]);
  const who = useStreamers(matchId);
  const found = useFoundPeople(name);
  const looking = name !== typed.trim() || found.isFetching;
  const wait = (id: string) => (what === id ? <ActivityIndicator color={colors.brand} /> : null);

  const add = (id: string, full: string) => {
    Keyboard.dismiss();
    void act(() => addMatchStreamer(matchId, id), `${full} can run the graphics now`, id).then((added) => added && setTyped(""));
  };
  /** Somebody new gets a message to sign in with; the others are simply added. */
  const invite = (email: string) => {
    Keyboard.dismiss();
    void act(async () => {
      const answer = await inviteMatchStreamer(email, matchId);
      if (!("message" in answer)) return { error: answer.error ?? "They could not be invited. Try again." };
      // Over this sheet: on an iPhone it would go with it.
      if (answer.shareEmail) await Share.share({ message: streamerInviteMessage(user?.user_metadata.full_name, answer.shareEmail, matchId) }).catch(() => undefined);
      toast.success(answer.shareEmail ? `${answer.shareEmail} can run the graphics once they have signed in` : answer.message);
      return null;
    }, undefined, email).then((invited) => invited && setTyped(""));
  };

  return (
    <>
      <SearchField value={typed} onChange={setTyped} placeholder="Add by name or email" />
      {is === "nothing" ? (
        who.data?.length ? (
          <List>
            {who.data.map((p) => asked === p.id ? (
              <View key={p.id} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
                <Ask id="streamer" title={`Remove ${p.full_name}?`} note="They can no longer change what the stream shows." yes="Remove" busy={what === p.id} onKeep={() => setAsked(null)} onYes={() => void act(() => removeMatchStreamer(matchId, p.id), `${p.full_name} no longer runs the graphics`, p.id).then(() => setAsked(null))} />
              </View>
            ) : (
              <Row key={p.id} title={p.full_name} lead={<Avatar name={p.full_name} url={p.avatar_url} size={36} />} end={<IconButton icon={UserMinus} label={`Remove ${p.full_name}`} disabled={busy} onPress={() => setAsked(p.id)} />} />
            ))}
          </List>
        ) : who.data ? (
          <T c="muted" center>Nobody yet, besides the scorers.</T>
        ) : who.isError ? (
          <CouldNotLoad what="the people" error={who.error} onRetry={() => void who.refetch()} />
        ) : <Bone height={56} />
      ) : is === "an email" ? (
        <List>
          <Row testID="invite-streamer" icon={Mail} title={`Add ${typed.trim()}`} note="Somebody new gets a message to sign in with" disabled={busy} end={wait(typed.trim()) ?? <UserPlus size={20} color={colors.onSoft} />} onPress={() => invite(typed.trim())} />
        </List>
      ) : is === "a name" ? (
        <>
          {found.data?.length && name ? (
            <List>
              {found.data.map((p) => {
                const there = who.data?.some((s) => s.id === p.id);
                return <Row key={p.id} testID={`add-streamer-${p.full_name}`} title={p.full_name} note={there ? "Runs the graphics already" : p.username ? `@${p.username}` : null} lead={<Avatar name={p.full_name} url={p.avatar_url} size={36} />} disabled={there || busy} end={there ? <View /> : wait(p.id) ?? <UserPlus size={20} color={colors.onSoft} />} onPress={() => add(p.id, p.full_name)} />;
              })}
            </List>
          ) : null}
          {looking ? <ActivityIndicator color={colors.brand} /> : found.isError ? <CouldNotLoad what="the people" error={found.error} onRetry={() => void found.refetch()} /> : <T v="small" c="muted" center>{found.data?.length ? "Somebody else? Type their email." : `Nobody called "${typed.trim()}" can sign in yet. Type their email to invite them.`}</T>}
        </>
      ) : (
        <T v="small" c="muted" center>Type the whole email.</T>
      )}
      {is === "nothing" && (who.data || !who.isError) ? <InvitedStreamers matchId={matchId} from={user?.user_metadata.full_name} /> : null}
    </>
  );
}
