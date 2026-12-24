import { useLocalSearchParams } from "expo-router";
import { CircleAlert, Lock, UsersRound } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useOnline } from "@/bridge/use-online";
import { useTeamViewer } from "@/data/team";
import { inningsInPlayOf } from "@/matches/match-words";
import { figuresOf, sidesOf } from "@/matches/replace";
import { ReplaceSheet, type Asked } from "@/matches/replace-sheet";
import { Avatar } from "@/ui/avatar";
import { Detail } from "@/ui/detail";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { Swipe } from "@/ui/swipe";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useAuth } from "~/lib/auth";
import { useMatchAdminQuery, useMatchDetailQuery } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";

/** For its scorers, during the match and after it: somebody recorded by mistake, and who really played. */
export default function PlayersPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, loading } = useAuth();
  const found = useMatchDetailQuery(id, { liveScorecard: true });
  const may = useMatchAdminQuery(id, user?.id);
  return (
    <Detail<Match> query={found} what="match" icon={CircleAlert}>
      {(match) =>
        may.data ? <Players match={match} />
          : may.data === false || (!user && !loading) ? <Empty icon={Lock} title="Only its scorers can replace a player" note="Ask one of them, or whoever started the match." action={user ? "See the match" : "Sign in"} onAction={() => go(user ? `/matches/${id}` : "/sign-in")} />
            : loadState(may) === "failed" ? <CouldNotLoad what="who scores this match" error={may.error} onRetry={() => void may.refetch()} />
              : <><Bone height={52} /><Bone height={300} /></>}
    </Detail>
  );
}

function Players({ match }: { match: Match }) {
  const { player } = useLocalSearchParams<{ player?: string }>();
  const online = useOnline();
  const sides = useMemo(() => sidesOf(match), [match]);
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ open: boolean; asked: Asked | null }>({ open: false, asked: null });
  // "Somebody else played", in the squads: that one is open, once they are among those who played.
  const [linked, setLinked] = useState(player);
  const onAsk = (asked: Asked) => { setLinked(undefined); setSheet({ open: true, asked }); };
  const meant = linked ? sides.flatMap((s) => s.played).find((p) => p.id === linked) : undefined;
  if (meant) { setPicked(meant.teamId); onAsk({ at: "who", part: meant }); }

  const live = match.status === "live";
  // While it is played, those at bat are most often meant.
  const side = sides.find((s) => s.team.id === (picked ?? (live ? inningsInPlayOf(match)?.team_id : null))) ?? sides[0]!;
  const { team, played, others } = side;
  const manages = useTeamViewer(team.id)?.manages;
  const photoOf = (id: string) => team.team_players?.find((p) => p.user_id === id)?.user?.avatar_url;
  if (sides.every((s) => s.played.length === 0)) return <Empty icon={UsersRound} title="Nobody has played yet" note="Once somebody has batted, bowled or fielded, you can put another player in their place." />;
  const names = sides.map((s) => ({ value: s.team.id, label: s.team.name }));
  return (
    <>
      <T c="muted">Tap who was recorded by mistake. Their runs, wickets and catches move to who really played. The score stays the same.</T>
      {online ? null : <T c="warning">{`No signal: a player can be replaced once it is back.${live ? " Whoever bats now can be changed without it: tap them on the scoring page." : ""}`}</T>}
      <Segmented label="Side" value={team.id} onChange={setPicked} items={names} />
      <Swipe items={names} value={team.id} onChange={setPicked} style={{ gap: 14 }}>
        {played.length > 0 ? (
          <List>
            {played.map((p) => <Row key={p.id} testID={`wrong-${p.name}`} title={p.name} note={figuresOf(p)} lead={<Avatar name={p.name} url={photoOf(p.id)} size={36} />} onPress={() => onAsk({ at: "who", part: p })} />)}
          </List>
        ) : <T c="muted" center>{`Nobody has batted, bowled or fielded for ${team.name} yet.`}</T>}
        {manages && others.length > 0 ? (
          <>
            <View style={{ paddingTop: 8 }}>
              <T v="label" accessibilityRole="header">{live ? "In the squad, nothing recorded yet" : "In the squad, did not play"}</T>
              <T v="small" c="muted">Added by mistake? Tap to take them off the squad.</T>
            </View>
            <List>
              {others.map((p) => <Row key={p.id} testID={`idle-${p.name}`} title={p.name} note={p.note} lead={<Avatar name={p.name} url={photoOf(p.id)} size={36} />} onPress={() => onAsk({ at: "remove", team, player: p })} />)}
            </List>
          </>
        ) : null}
      </Swipe>
      <ReplaceSheet
        match={match} sides={sides} {...sheet}
        onTurn={(from, next) => setSheet((s) => (s.open && s.asked === from ? (next ? { open: true, asked: next } : { ...s, open: false }) : s))}
      />
    </>
  );
}
