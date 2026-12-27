import { useQuery } from "@tanstack/react-query";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { ChevronDown, Send, UserRoundCheck, UserRoundSearch } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Share, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { calledLikeMe, useWhoIMayBe, useWithoutAccount } from "@/data/claims";
import type { PlayerPage } from "@/data/player";
import type { TeamPage } from "@/data/team";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import type { ClaimToAnswer, NamedPlayer, NamedTeam } from "~/lib/claims/types";
import { addMeLine, addMeText, NOT_IN_IT } from "~/lib/claims/words";
import { AsksOnHome } from "./answer";
import { runsAll } from "./claims";
import { dropDone, offered, unsaid, useKept } from "./kept";
import { MyClaimCard } from "./my-claim";
import { Candidates, IsItYou, ThatsMe } from "./thats-me";
import { useSendLink } from "./use-send-link";

/** On Home, where today's things to do stand: who waits for my answer, how my own stands, and who I may have been. `alone`: I am in no team yet. */
export function OnHome({ uid, asks, alone }: { uid: string; asks: readonly ClaimToAnswer[]; alone: boolean }) {
  const { mine } = useKept(uid);
  // Not while they are still being let in.
  const inFront = useIsFocused();
  const maybe = useWhoIMayBe(uid, alone && inFront);
  return (
    <>
      <AsksOnHome claims={asks} />
      {mine.map((c) => <MyClaimCard key={c.id} claim={c} />)}
      <IsItYou uid={uid} players={maybe} />
    </>
  );
}

/** On one's own page, above the figures. `played`: there are some, so nothing is asked by itself. */
export function OnMyPage({ uid, played }: { uid: string; played: boolean }) {
  useQuery({ ...calledLikeMe(uid), enabled: !played });
  const kept = useKept(uid);
  // Read here, above the figures themselves: not said another time.
  useEffect(() => () => dropDone(uid), [uid]);
  return (
    <>
      {kept.mine.map((c) => <MyClaimCard key={c.id} claim={c} way={false} />)}
      {played ? null : <IsItYou uid={uid} players={offered(kept)} />}
    </>
  );
}

/** Below them: the way to look for oneself at any time. */
export const MatchesMissing = () => (
  <List><Row testID="matches-missing" icon={UserRoundSearch} title="Are matches missing?" note="You may have played under another name" onPress={() => go("/join")} /></List>
);

/** On the page of a player without an account: a row for the one it may be, and the link for whoever runs their teams. */
export function OnTheirPage({ player, teams }: { player: NamedPlayer; teams: PlayerPage["teams"] }) {
  const colors = useColors();
  const uid = useAuth().user?.id;
  const claim = useKept(uid ?? "").mine.find((c) => c.player.id === player.id);
  const { sending, note, send } = useSendLink(player.id);
  const [open, setOpen] = useState(false);
  if (claim) return <MyClaimCard claim={claim} />;
  // A team that only took them along has no say over them.
  const own = teams.filter((t) => !t.guest);
  const runs = runsAll(own, uid);
  return (
    <List>
      {runs ? (
        <Row testID="send-link" icon={Send} title={note ? "Send it" : "Send their link"} note={note ?? `${player.name} has no account yet`} noteLines={5} disabled={sending} end={sending ? <ActivityIndicator color={colors.brand} /> : undefined} onPress={() => void send(own[0]!.team.id)} />
      ) : null}
      <View>
        <Row testID="is-this-you" expanded={open} icon={UserRoundCheck} title="Is this you?" note={open ? null : "All of it can be yours"} end={open ? <View /> : <ChevronDown size={18} color={colors.mutedText} />} onPress={() => setOpen(!open)} />
        {open ? <ThatsMe player={player} /> : null}
      </View>
    </List>
  );
}

const putAway = () => router.setParams({ me: undefined });

/** Whose name is not there: how they get into the squad with the account they have. */
function NotInIt({ team }: { team: NamedTeam }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  const name = user?.user_metadata.full_name ?? user?.email ?? "";
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <View>
        <T v="strong">Not in the squad yet?</T>
        <T v="small" c="muted">{user ? addMeLine(team, name) : `Sign in, and whoever runs ${team.name} can add you.`}</T>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {user ? <Button testID="ask-to-be-added" size="sm" look="soft" icon={Send} label="Ask them" onPress={() => void Share.share({ message: addMeText(team, name, SITE_URL) }).catch(() => undefined)} />
          : <Button testID="sign-in-to-be-added" size="sm" look="soft" label="Sign in" onPress={() => go("/sign-in?known=1")} />}
        <Button testID="not-now" size="sm" look="ghost" label="Not now" onPress={putAway} />
      </View>
    </Card>
  );
}

/** For who came by the link sent to the team's group: one of these is their name. Above the squad, until they are in it or put it away. */
export function WhichOne({ team, squad }: TeamPage) {
  const uid = useAuth().user?.id;
  const { mine } = useKept(uid ?? "");
  const none = useLocalSearchParams<{ me?: string }>().me === NOT_IN_IT;
  // Of a player in many teams only three are told. Once they are that player, they have the place in the squad.
  const here = mine.filter((c) => c.player.teams.some((t) => t.id === team.id) || squad.some((p) => p.user_id === (c.state === "done" ? uid : c.player.id)));
  const asks = !here.length && !squad.some((p) => p.user_id === uid);
  const query = useWithoutAccount(team.id, asks && !none);
  if (here.length) return here.map((c) => <MyClaimCard key={c.id} claim={c} />);
  if (!asks) return null;
  const state = loadState(query);
  const players = unsaid(query.data ?? [], mine);
  if (none || (state === "ready" && !players.length)) return <NotInIt team={team} />;
  return (
    <>
      <SectionTitle title="Which one are you?" action={players.length ? "None of these" : undefined} onAction={() => router.setParams({ me: NOT_IN_IT })} />
      {state === "loading" ? <Bone height={200} round={radius.lg} />
        : state !== "ready" ? <CouldNotLoad what="the names" error={query.error} onRetry={() => void query.refetch()} />
        : <Candidates inSquad players={players} />}
    </>
  );
}
