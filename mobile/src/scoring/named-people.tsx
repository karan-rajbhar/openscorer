import type { UseQueryResult } from "@tanstack/react-query";
import { Mail, UserMinus, UserPlus } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Keyboard, Share, View } from "react-native";
import { toast } from "@/bridge/toast";
import { useOnline } from "@/bridge/use-online";
import { useFoundPeople } from "@/data/streams";
import { useAct } from "@/data/use-act";
import { Avatar } from "@/ui/avatar";
import { IconButton } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import type { MatchScorerUser } from "~/app/matches/mutations";
import { Ask } from "./ask";
import { typedIs } from "./people";

type Changed = Promise<{ error: string | null }>;

interface NamedPeopleProps {
  /** Of its rows: `add-streamer-Mira Sen`, `invite-streamer`. */
  id: string;
  who: UseQueryResult<MatchScorerUser[]>;
  /** What it means to be named. */
  note?: string;
  says: {
    nobody: string;
    /** Of somebody found who is named already. */
    already: string;
    /** What somebody loses who is taken off. */
    loses: string;
    added: (name: string) => string;
    removed: (name: string) => string;
    /** Of somebody who has to sign in first. */
    invited: (email: string) => string;
  };
  add: (id: string) => Changed;
  remove: (id: string) => Changed;
  invite: (email: string) => Promise<{ error: string } | { message: string; shareEmail: string | null }>;
  /** The message for somebody new. */
  message: (email: string) => string;
  /** Who was invited and is not here yet. */
  children: ReactNode;
}

/** Who is named for something others run: somebody more by name or email, and somebody taken off again. */
export function NamedPeople({ id, who, note, says, add, remove, invite, message, children }: NamedPeopleProps) {
  const colors = useColors();
  const { act, busy, what } = useAct();
  const [typed, setTyped] = useState("");
  const [name, setName] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const online = useOnline();
  // Nobody can be looked for: who is named stays on screen, and what was typed is kept.
  const is = online ? typedIs(typed) : "nothing";
  useEffect(() => {
    const t = setTimeout(() => setName(is === "a name" ? typed.trim() : ""), 250);
    return () => clearTimeout(t);
  }, [typed, is]);
  const found = useFoundPeople(name);
  const looking = name !== typed.trim() || found.isFetching;
  const wait = (of: string) => (what === of ? <ActivityIndicator color={colors.brand} /> : null);

  const addOne = (p: MatchScorerUser) => {
    Keyboard.dismiss();
    void act(() => add(p.id), says.added(p.full_name), p.id).then((added) => added && setTyped(""));
  };
  /** Somebody new gets a message to sign in with; the others are simply added. */
  const inviteOne = (email: string) => {
    Keyboard.dismiss();
    void act(async () => {
      const answer = await invite(email);
      if ("error" in answer) return answer;
      // Over this sheet: on an iPhone it would go with it.
      if (answer.shareEmail) await Share.share({ message: message(answer.shareEmail) }).catch(() => undefined);
      toast.success(answer.shareEmail ? says.invited(answer.shareEmail) : answer.message);
      return null;
    }, undefined, email).then((invited) => invited && setTyped(""));
  };

  return (
    <>
      {online ? <SearchField value={typed} onChange={setTyped} placeholder="Add by name or email" /> : <T c="muted">No signal: this can be changed once it is back.</T>}
      {is === "nothing" && note ? <T v="small" c="muted">{note}</T> : null}
      {is === "nothing" ? (
        who.data?.length ? (
          <List>
            {who.data.map((p) => asked === p.id ? (
              <View key={p.id} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
                <Ask id={id} title={`Remove ${p.full_name}?`} note={says.loses} yes="Remove" busy={what === p.id} onKeep={() => setAsked(null)} onYes={() => void act(() => remove(p.id), says.removed(p.full_name), p.id).then(() => setAsked(null))} />
              </View>
            ) : (
              <Row key={p.id} title={p.full_name} lead={<Avatar name={p.full_name} url={p.avatar_url} size={36} />} end={<IconButton icon={UserMinus} label={`Remove ${p.full_name}`} disabled={busy || !online} onPress={() => setAsked(p.id)} />} />
            ))}
          </List>
        ) : who.data ? (
          <T c="muted" center>{says.nobody}</T>
        ) : loadState(who) === "failed" ? (
          <CouldNotLoad what="the people" error={who.error} onRetry={() => void who.refetch()} />
        ) : <Bone height={56} />
      ) : is === "an email" ? (
        <List>
          <Row testID={`invite-${id}`} icon={Mail} title={`Add ${typed.trim()}`} note="Somebody new gets a message to sign in with" disabled={busy} end={wait(typed.trim()) ?? <UserPlus size={20} color={colors.onSoft} />} onPress={() => inviteOne(typed.trim())} />
        </List>
      ) : is === "a name" ? (
        <>
          {found.data?.length && name ? (
            <List>
              {found.data.map((p) => {
                const there = who.data?.some((s) => s.id === p.id);
                return <Row key={p.id} testID={`add-${id}-${p.full_name}`} title={p.full_name} note={there ? says.already : p.username ? `@${p.username}` : null} lead={<Avatar name={p.full_name} url={p.avatar_url} size={36} />} disabled={there || busy} end={there ? <View /> : wait(p.id) ?? <UserPlus size={20} color={colors.onSoft} />} onPress={() => addOne(p)} />;
              })}
            </List>
          ) : null}
          {looking ? <ActivityIndicator color={colors.brand} /> : found.isError ? <CouldNotLoad what="the people" error={found.error} onRetry={() => void found.refetch()} /> : <T v="small" c="muted" center>{found.data?.length ? "Somebody else? Type their email." : `Nobody called "${typed.trim()}" can sign in yet. Type their email to invite them.`}</T>}
        </>
      ) : (
        <T v="small" c="muted" center>Type the whole email.</T>
      )}
      {is === "nothing" && (who.data || !who.isError) ? children : null}
    </>
  );
}
