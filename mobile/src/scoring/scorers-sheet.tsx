import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Share2, UserMinus, UserPlus, Video } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Keyboard, Share, View } from "react-native";
import { toast } from "@/bridge/toast";
import { STREAMERS, Streamers } from "@/streams/streamers";
import { Avatar } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { inviteToApp } from "~/app/invitations/actions";
import { callServer } from "~/app/matches/[id]/score/screen/call-server";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { addMatchScorer, getMatchScorers, removeMatchScorer, searchScorers } from "~/app/matches/mutations";
import { inviteMessage, scoringLinkMessage } from "~/lib/invite-message";
import type { Match } from "~/lib/match-types";
import { Ask } from "./ask";
import { InvitedScorers } from "./invited-scorers";
import { scorerRows, typedIs } from "./people";

/** What it takes of the scoring page: the match's own page opens it too. */
type Scored = Pick<LoadedScreen, "matchId" | "user" | "isOffline"> & { match: Pick<Match, "title" | "scheduled_at" | "venue"> };

/** Who may score this match, somebody more, and the link that opens it for them. */
export function ScorersSheet({ s, open, onClose }: { s: Scored; open: boolean; onClose: () => void }) {
  return open ? <Scorers s={s} onClose={onClose} /> : null;
}

/** The answer, or the reason as an error: a query knows only that. */
async function answered<T>(work: Promise<{ data: T | null; error: string | null }>): Promise<T> {
  const { data, error } = await work;
  if (error || !data) throw new Error(error ?? "Not found");
  return data;
}

function Scorers({ s, onClose }: { s: Scored; onClose: () => void }) {
  const colors = useColors();
  const queries = useQueryClient();
  const { matchId, isOffline } = s;
  const match = { id: matchId, title: s.match.title, scheduled_at: s.match.scheduled_at, venue: s.match.venue };
  const [typed, setTyped] = useState("");
  const [name, setName] = useState("");
  /** Being added or taken off: one at a time. */
  const [busy, setBusy] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const [streamers, setStreamers] = useState(false);
  const is = typedIs(typed);
  useEffect(() => {
    const t = setTimeout(() => setName(is === "a name" ? typed.trim() : ""), 250);
    return () => clearTimeout(t);
  }, [typed, is]);
  const who = useQuery({ queryKey: ["app", "matchScorers", matchId], queryFn: () => answered(getMatchScorers(matchId)), enabled: !isOffline });
  const found = useQuery({ queryKey: ["app", "searchScorers", name], queryFn: () => answered(searchScorers(name)), enabled: name.length > 0 && !isOffline, placeholderData: keepPreviousData });
  const rows = who.data ? scorerRows(who.data, s.user?.id) : [];
  const looking = is === "a name" && (name !== typed.trim() || found.isFetching);

  const change = async (id: string, work: () => Promise<string | null>) => {
    setBusy(id);
    const done = await work();
    setBusy(null);
    if (!done) return;
    toast.success(done);
    setTyped("");
    setAsked(null);
    // Those who are invited with them.
    void queries.invalidateQueries({ queryKey: ["app", "matchScorers", matchId] });
  };
  const add = (id: string, full: string) => change(id, async () => {
    Keyboard.dismiss();
    const res = await callServer(() => addMatchScorer(matchId, id));
    if (res.error) toast.error(res.error);
    return res.error ? null : `${full} can score this match now`;
  });
  /** Somebody new gets a message to sign in with; the others are simply added. */
  const invite = (email: string) => change(email, async () => {
    Keyboard.dismiss();
    const res = await callServer<Awaited<ReturnType<typeof inviteToApp>>>(() => inviteToApp(email, matchId));
    if (!("message" in res)) {
      toast.error(res.error ?? "They could not be invited. Try again.");
      return null;
    }
    // Over this sheet: on an iPhone it would go with it.
    if (res.shareEmail) await Share.share({ message: inviteMessage(s.user?.user_metadata.full_name, res.shareEmail, match) }).catch(() => undefined);
    return res.shareEmail ? `${res.shareEmail} can score once they have signed in` : (res.message ?? null);
  });
  const remove = (id: string, full: string) => change(id, async () => {
    const res = await callServer(() => removeMatchScorer(matchId, id));
    if (res.error) toast.error(res.error);
    return res.error ? null : `${full} no longer scores this match`;
  });

  // Another step of the same sheet: who runs the graphics of its stream, and nothing more.
  if (streamers) return <Sheet open tall onClose={onClose} {...STREAMERS}><Streamers matchId={matchId} /></Sheet>;
  return (
    <Sheet
      open
      tall
      onClose={onClose}
      title="Scorers"
      note="They record balls and correct them, as you do"
      footer={
        <>
          <Button testID="send-scoring-link" wide icon={Share2} label="Send the scoring link" onPress={() => void Share.share({ message: scoringLinkMessage(match) }).catch(() => undefined)} />
          <T v="small" c="muted" center>It opens scoring for the people listed here.</T>
        </>
      }
    >
      {isOffline ? (
        <T c="muted">No signal: who may score can be changed once it is back.</T>
      ) : (
        <SearchField value={typed} onChange={setTyped} placeholder="Add by name or email" />
      )}
      {isOffline || is === "nothing" ? (
        who.data ? (
          <List>
            {rows.map((p) => asked === p.id ? (
              <View key={p.id} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
                <Ask id="scorer" title={`Remove ${p.full_name}?`} note="They can follow the match, but no longer score it." yes="Remove" busy={busy === p.id} onKeep={() => setAsked(null)} onYes={() => void remove(p.id, p.full_name)} />
              </View>
            ) : (
              <Row
                key={p.id}
                title={p.full_name}
                note={p.note}
                lead={<Avatar name={p.full_name} url={p.avatar_url} size={36} />}
                end={p.removable && !isOffline ? <IconButton icon={UserMinus} label={`Remove ${p.full_name}`} disabled={Boolean(busy)} onPress={() => setAsked(p.id)} /> : undefined}
              />
            ))}
            {isOffline ? null : <Row testID="streamers" icon={Video} title={STREAMERS.title} note="For somebody who does not score" onPress={() => setStreamers(true)} />}
          </List>
        ) : isOffline ? null : who.isError ? (
          <CouldNotLoad what="the scorers" error={who.error} onRetry={() => void who.refetch()} />
        ) : (
          <><Bone height={56} /><Bone height={56} /></>
        )
      ) : is === "an email" ? (
        <List>
          <Row testID="invite-scorer" icon={Mail} title={`Add ${typed.trim()}`} note="Somebody new gets a message to sign in with" disabled={Boolean(busy)} end={busy ? <ActivityIndicator color={colors.primary} /> : <UserPlus size={20} color={colors.onSoft} />} onPress={() => void invite(typed.trim())} />
        </List>
      ) : is === "a name" ? (
        <>
          {found.data?.length && name ? (
            <List>
              {found.data.map((p) => {
                const scores = rows.some((r) => r.id === p.id);
                return (
                  <Row
                    key={p.id}
                    testID={`add-scorer-${p.full_name}`}
                    title={p.full_name}
                    note={scores ? "Scores this match already" : p.username ? `@${p.username}` : null}
                    lead={<Avatar name={p.full_name} url={p.avatar_url} size={36} />}
                    disabled={scores || Boolean(busy)}
                    end={busy === p.id ? <ActivityIndicator color={colors.primary} /> : scores ? <View /> : <UserPlus size={20} color={colors.onSoft} />}
                    onPress={() => void add(p.id, p.full_name)}
                  />
                );
              })}
            </List>
          ) : null}
          {looking ? <ActivityIndicator color={colors.primary} /> : found.isError ? <CouldNotLoad what="the people" error={found.error} onRetry={() => void found.refetch()} /> : <T v="small" c="muted" center>{found.data?.length ? "Somebody else? Type their email." : `Nobody called "${typed.trim()}" can sign in yet. Type their email to invite them.`}</T>}
        </>
      ) : (
        <T v="small" c="muted" center>Type the whole email.</T>
      )}
      {(isOffline || is === "nothing") && (who.data || !who.isError) ? <InvitedScorers match={match} from={s.user?.user_metadata.full_name} offline={isOffline} /> : null}
    </Sheet>
  );
}
