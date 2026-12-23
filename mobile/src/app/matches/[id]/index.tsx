import { Stack, useIsFocused, useLocalSearchParams } from "expo-router";
import { CircleAlert, Radio, Share2 } from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { play } from "@/bridge/haptics";
import { feelOfBall } from "@/feel/patterns";
import { Balls } from "@/matches/balls";
import { SideLine, StatusChip } from "@/matches/match-card";
import { openShare } from "@/matches/match-sheet-store";
import { matchNote } from "@/matches/match-words";
import { Scorecard } from "@/matches/scorecard";
import { Stats } from "@/matches/stats";
import { OverStrip } from "@/ui/ball";
import { Avatar } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Card } from "@/ui/card";
import { Figures } from "@/ui/figures";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { usePull } from "@/ui/screen";
import { Bone, Empty, useWhy } from "@/ui/states";
import { Swipe } from "@/ui/swipe";
import { Tabs } from "@/ui/tabs";
import { Bat } from "@/ui/bat";
import { T } from "@/ui/text";
import { alpha, useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { deliveryLabel, matchFormatLabel, sidesInBattingOrder, tossSentence } from "~/lib/cricket";
import { creaseOrder } from "~/lib/crease-order";
import { cardDate, timeOfDay } from "~/lib/dates";
import { useMatchAdminQuery, useMatchBallLogQuery, useMatchDetailQuery } from "~/lib/hooks/useMatchQueries";
import type { MatchSide } from "~/lib/match-lines";
import { performerLines } from "~/lib/match-lines";
import { matchTabFrom, matchTabsOf, type MatchTab } from "~/lib/match-tabs";
import { competitionNameOf, type Match } from "~/lib/match-types";
import { playerAwardOf } from "~/lib/player-award";
import { inSquadOrder } from "~/lib/player-order";

export default function MatchPage() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const queries = useQueryClient();
  const { user } = useAuth();
  const found = useMatchDetailQuery(id, { liveScorecard: true });
  const { data: match, refetch } = found;
  const { data: mayScore } = useMatchAdminQuery(id, user?.id);
  // The tab the link asked for, until another is tapped or asked for.
  const [picked, setPicked] = useState<{ asked?: string; tab: MatchTab }>();
  const shown = picked && picked.asked === tab ? picked.tab : matchTabFrom(tab);
  // Each tab from its top: the score scrolled away stays away.
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(0);
  const [room, setRoom] = useState({ page: 0, score: 0, tabs: 0 });
  const setShown = (next: MatchTab) => {
    setPicked({ asked: tab, tab: next });
    if (scrolled.current > room.score) page.current?.scrollTo({ y: room.score, animated: false });
  };
  const pull = usePull(() => Promise.all([refetch(), queries.invalidateQueries({ queryKey: ["matchBallLog", id] })]));

  const why = useWhy(found.error);
  if (!match) {
    const failed = loadState(found) === "failed";
    return (
      <View style={{ flex: 1, padding: 16, gap: 14, backgroundColor: colors.background }}>
        {loadState(found) === "loading" ? <><Bone height={180} /><Bone height={44} /><Bone height={220} /></> : (
          <Empty icon={CircleAlert} title={failed ? "The match did not open" : "This match does not exist"} note={failed ? why : "It may have been deleted."} action="Try again" onAction={() => void refetch()} />
        )}
      </View>
    );
  }
  const sides = sidesInBattingOrder(match) as MatchSide[];
  const live = match.status === "live" || match.status === "innings_break";
  const tabs = matchTabsOf(match);
  const over = match.status === "completed" || match.status === "abandoned";
  const open = tabs.some((t) => t.value === shown) ? shown : "summary";
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: competitionNameOf(match) || "Match", headerRight: () => <IconButton icon={Share2} label="Share the match" onPress={() => openShare(match)} /> }} />
      <ScrollView
        ref={page}
        refreshControl={pull}
        stickyHeaderIndices={[1]}
        scrollEventThrottle={32}
        onScroll={(e) => { scrolled.current = e.nativeEvent.contentOffset.y; }}
        onLayout={(e) => { const { height } = e.nativeEvent.layout; setRoom((r) => ({ ...r, page: height })); }}
        contentContainerStyle={{ paddingBottom: inset.bottom + 32 }}
      >
        <View onLayout={(e) => { const { height } = e.nativeEvent.layout; setRoom((r) => ({ ...r, score: height })); }} style={{ padding: 16, paddingTop: 4 }}>
          <Card style={{ padding: 18, gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <T v="small" c="muted" numberOfLines={1} style={{ flex: 1 }}>{[matchFormatLabel(match), match.venue].filter(Boolean).join(" · ")}</T>
              <StatusChip match={match} />
            </View>
            {sides.map((s) => <SideLine key={s.team.id} side={s} match={match} big />)}
            <T v="label" style={{ color: live ? colors.danger : colors.foreground }}>{matchNote(match, sides)}</T>
            {mayScore && !over ? <Button testID="score-match" wide icon={Radio} label={match.status === "scheduled" ? "Start scoring" : "Score this match"} onPress={() => go(`/matches/${id}/score`)} /> : null}
          </Card>
        </View>
        <View onLayout={(e) => { const { height } = e.nativeEvent.layout; setRoom((r) => ({ ...r, tabs: height })); }} style={{ backgroundColor: colors.background }}>
          <Tabs items={tabs} value={open} onChange={setShown} />
        </View>
        {/* As high as the screen: a short tab can be swiped anywhere, and keeps its place under the tabs. */}
        <Swipe items={tabs} value={open} onChange={setShown} style={{ minHeight: Math.max(0, room.page - room.tabs - inset.bottom - 32), padding: 16, gap: 14, width: "100%", maxWidth: 720, alignSelf: "center" }}>
          {open === "scorecard" ? <Scorecard match={match} /> : open === "balls" ? <Balls match={match} /> : open === "stats" ? <Stats match={match} /> : open === "squads" ? <Squads match={match} /> : <Summary match={match} live={live} />}
        </Swipe>
      </ScrollView>
    </View>
  );
}

function Summary({ match, live }: { match: Match; live: boolean }) {
  const award = playerAwardOf(match);
  const teams = [match.team1, match.team2];
  const toss = match.toss_winner_team_id ? tossSentence((match.toss_winner_team_id === match.team2_id ? match.team2 : match.team1).name, match.toss_decision) : null;
  const details: [string, string | null | undefined][] = [
    ["When", match.scheduled_at ? `${cardDate(match.scheduled_at)}, ${timeOfDay(match.scheduled_at)}` : null],
    ["Ground", match.venue],
    ["Toss", toss],
    ["Umpires", [match.umpire1_name, match.umpire2_name].filter(Boolean).join(", ")],
  ];
  return (
    <>
      {live && <LiveNow match={match} />}
      {award && (
        <Card style={{ padding: 16, gap: 4 }} onPress={() => go(`/players/${award.userId}`)} label={`Player of the match: ${award.name}`}>
          <T v="small" c="muted">Player of the match</T>
          <T v="heading">{award.name}</T>
          <T v="small" c="muted">{[award.batting && `${award.batting.runs}${award.batting.notOut ? "*" : ""} (${award.batting.balls})`, award.bowling && `${award.bowling.wickets}/${award.bowling.runs}`].filter(Boolean).join(" and ")}</T>
        </Card>
      )}
      {!live && match.innings?.length ? teams.map((t) => {
        const lines = performerLines(match, t.id);
        return lines.length ? (
          <Card key={t.id} style={{ padding: 16, gap: 6 }}>
            <T v="strong">{t.name}</T>
            {lines.map((l) => <T key={l.text} v="small" c="muted">{l.text}</T>)}
          </Card>
        ) : null;
      }) : null}
      <SectionTitle title="Match details" />
      <Card style={{ padding: 16, gap: 12 }}>
        {details.filter(([, v]) => v).map(([label, v]) => (
          <View key={label} style={{ flexDirection: "row", gap: 12 }}>
            <T v="small" c="muted" style={{ width: 78 }}>{label}</T>
            <T v="small" style={{ flex: 1 }}>{v}</T>
          </View>
        ))}
      </Card>
      <List>
        {teams.map((t) => <Row key={t.id} title={t.name} note="Team page" onPress={() => go(`/teams/${t.id}`)} />)}
      </List>
    </>
  );
}

interface LoggedBall { id: string; innings_id?: string; over_number?: number; runs_scored?: number | null; extras?: number | null; is_wicket?: boolean | null }

/** Following a match, a new four, six or wicket is felt as the scorer felt it. */
function useBallFeel(balls: readonly LoggedBall[], ready: boolean) {
  // Not under the scoring screen, which has its own.
  const watching = useIsFocused();
  const seen = useRef<number | null>(null);
  const last = balls.at(-1);
  useEffect(() => {
    if (!ready) return;
    const before = seen.current;
    seen.current = balls.length;
    const feel = last && feelOfBall(last);
    if (watching && feel && before !== null && balls.length === before + 1) play(feel);
  }, [ready, watching, balls.length, last]);
}

/** Who is in, who bowls, and the balls of this over. */
function LiveNow({ match }: { match: Match }) {
  const colors = useColors();
  const log = useMatchBallLogQuery(match.id);
  const inn = match.innings?.find((i) => !i.is_completed) ?? match.innings?.at(-1);
  const balls = ((log.data ?? []) as unknown as LoggedBall[]).filter((b) => b.innings_id === inn?.id);
  useBallFeel(balls, log.data !== undefined);
  if (!inn) return null;
  const nameOf = (id: string) => [...(match.team1?.team_players ?? []), ...(match.team2?.team_players ?? [])].find((p) => p.user_id === id)?.user?.full_name ?? "Player";
  const crease = (inn.batting_performances ?? []).filter((b) => b.is_current_batsman);
  const bat = creaseOrder(inn, crease.find((b) => b.is_striker)?.user_id, crease.find((b) => !b.is_striker)?.user_id).flatMap((id) => crease.find((b) => b.user_id === id) ?? []);
  const bowl = (inn.bowling_performances ?? []).find((b) => b.is_current_bowler);
  const last = balls.at(-1)?.over_number;
  const strip = balls.filter((b) => b.over_number === last).map((b) => deliveryLabel(b as never));
  return (
    <>
      {bat.length > 0 && (
        <Card style={{ padding: 16, gap: 10 }}>
          {bat.map((b) => (
            <View key={b.user_id} accessible accessibilityLabel={`${nameOf(b.user_id)}, ${b.runs_scored} off ${b.balls_faced}${b.is_striker ? ", on strike" : ""}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Bat color={b.is_striker ? colors.link : alpha(colors.mutedText, 0.35)} />
              <T v={b.is_striker ? "strong" : "body"} numberOfLines={1} style={{ flex: 1 }}>{nameOf(b.user_id)}</T>
              <T v="strong" figures>{b.runs_scored} ({b.balls_faced})</T>
            </View>
          ))}
          {bowl && (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <T c="muted" numberOfLines={1} style={{ flex: 1 }}>{nameOf(bowl.user_id)} bowling</T>
              <T v="strong" figures>{bowl.wickets_taken}/{bowl.runs_conceded}</T>
            </View>
          )}
          {strip.length > 0 && <OverStrip balls={strip} perOver={match.balls_per_over ?? 6} />}
        </Card>
      )}
      <Figures rows={[["Fours", (inn.batting_performances ?? []).reduce((n, b) => n + (b.fours ?? 0), 0)], ["Sixes", (inn.batting_performances ?? []).reduce((n, b) => n + (b.sixes ?? 0), 0)], ["Extras", inn.extras_total ?? 0]]} />
    </>
  );
}

function Squads({ match }: { match: Match }) {
  return (
    <>
      {[match.team1, match.team2].map((t) => (
        <View key={t.id} style={{ gap: 10 }}>
          <SectionTitle title={t.name} />
          {t.team_players?.length ? (
            <List>
              {inSquadOrder(t.team_players).map((p) => (
                <Row
                  key={p.user_id}
                  title={p.user?.full_name ?? "Player"}
                  note={p.role_in_team === "captain" ? "Captain" : p.role_in_team === "vice_captain" ? "Vice-captain" : p.role_in_team === "wicket_keeper" ? "Wicket-keeper" : null}
                  lead={<Avatar name={p.user?.full_name ?? "Player"} url={p.user?.avatar_url} size={36} />}
                  onPress={() => go(`/players/${p.user_id}`)}
                />
              ))}
            </List>
          ) : <T c="muted">No squad yet.</T>}
        </View>
      ))}
    </>
  );
}
