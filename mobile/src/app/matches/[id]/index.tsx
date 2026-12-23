import { useQueryClient } from "@tanstack/react-query";
import { Stack, useIsFocused, useLocalSearchParams } from "expo-router";
import { ChevronRight, CircleAlert, Radio, Share2 } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { play } from "@/bridge/haptics";
import { feelOfBall } from "@/feel/patterns";
import { Balls } from "@/matches/balls";
import { sideSaid } from "@/matches/card-words";
import { competitionOf } from "@/matches/details";
import { SideLine, StatusChip } from "@/matches/match-card";
import { openShare } from "@/matches/match-sheet-store";
import { inningsInPlayOf, isLive, isPlaying, matchNote, quietSince } from "@/matches/match-words";
import { Scorecard } from "@/matches/scorecard";
import { Squads } from "@/matches/squads";
import { Stats } from "@/matches/stats";
import { Summary } from "@/matches/summary";
import { Button, IconButton } from "@/ui/button";
import { Card } from "@/ui/card";
import { Detail } from "@/ui/detail";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { TabbedPage } from "@/ui/tabbed-page";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { matchFormatLabel, sidesInBattingOrder } from "~/lib/cricket";
import { useLiveState } from "~/lib/hooks/useLiveState";
import { useMatchAdminQuery, useMatchBallLogQuery, useMatchDetailQuery } from "~/lib/hooks/useMatchQueries";
import type { MatchSide } from "~/lib/match-lines";
import { matchTabFrom, matchTabsOf, type MatchTab } from "~/lib/match-tabs";
import type { Match } from "~/lib/match-types";
import { isTwoInningsMatch } from "~/lib/multi-innings";

export default function MatchPage() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const queries = useQueryClient();
  const found = useMatchDetailQuery(id, { liveScorecard: true });
  // The tab the link asked for, until another is tapped or asked for.
  const [picked, setPicked] = useState<{ asked?: string; tab: MatchTab }>();
  const shown = picked && picked.asked === tab ? picked.tab : matchTabFrom(tab);
  const [innings, setInnings] = useState<string | null>(null);
  // "Full scorecard", tapped far down the summary: the page anew, so that the innings is read from its start.
  const [turn, setTurn] = useState(0);
  const openInnings = (inningsId: string) => { setInnings(inningsId); setPicked({ asked: tab, tab: "scorecard" }); setTurn(turn + 1); };
  const refresh = () => Promise.all([found.refetch(), queries.invalidateQueries({ queryKey: ["matchBallLog", id] })]);
  return (
    <Detail<Match> query={found} what="match" icon={CircleAlert} whole>
      {(match) => {
        const tabs = matchTabsOf(match);
        const open = tabs.some((t) => t.value === shown) ? shown : "summary";
        return (
          <>
            <Stack.Screen options={{ title: [match.team1, match.team2].map((t) => t.short_name?.trim() || t.name).join(" v "), headerRight: () => <IconButton icon={Share2} label="Share the match" onPress={() => openShare(match)} /> }} />
            {isLive(match) && <Follow match={match} />}
            <TabbedPage key={turn} head={<Score match={match} />} tabs={tabs} value={open} onChange={(next) => setPicked({ asked: tab, tab: next })} refresh={refresh}>
              {open === "scorecard" ? <Scorecard match={match} picked={innings} onPick={setInnings} /> : open === "balls" ? <Balls match={match} /> : open === "stats" ? <Stats match={match} /> : open === "squads" ? <Squads match={match} /> : <Summary match={match} onInnings={openInnings} />}
            </TabbedPage>
          </>
        );
      }}
    </Detail>
  );
}

/** Where it is played, both sides with their score, how it stands, and the way to score it for who may. */
function Score({ match }: { match: Match }) {
  const colors = useColors();
  const { user } = useAuth();
  const { data: mayScore } = useMatchAdminQuery(match.id, user?.id);
  const sides = sidesInBattingOrder(match) as MatchSide[];
  const over = match.status === "completed" || match.status === "abandoned";
  const competition = competitionOf(match);
  // Beside two innings' scores, or in large letters, a whole name is cut down to a letter or two.
  const tight = useWindowDimensions().fontScale >= 1.3 || isTwoInningsMatch(match);
  const shown = (s: MatchSide): MatchSide => (tight && s.team.short_name?.trim() ? { ...s, team: { ...s.team, name: s.team.short_name } } : s);
  return (
    <Card style={{ paddingHorizontal: 18, paddingVertical: 16, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {competition ? (
          <Press onPress={() => go(competition.path)} hitSlop={{ top: 14, bottom: 8, left: 18 }} accessibilityLabel={competition.name} style={{ flex: 1, borderRadius: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <T v="label" c="link" numberOfLines={1} style={{ flexShrink: 1 }}>{competition.name}</T>
              <ChevronRight size={16} color={colors.link} />
            </View>
          </Press>
        ) : <T v="small" c="muted" numberOfLines={1} style={{ flex: 1 }}>{[matchFormatLabel(match), match.venue].filter(Boolean).join(" · ")}</T>}
        <StatusChip match={match} />
      </View>
      <View style={{ gap: 6 }}>
        {sides.map((s) => (
          <Press key={s.team.id} onPress={() => go(`/teams/${s.team.id}`)} accessibilityLabel={sideSaid(match, s)} style={{ marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.md }}>
            <SideLine side={shown(s)} match={match} big />
          </Press>
        ))}
      </View>
      <T v="label" style={{ color: isLive(match) ? colors.danger : colors.foreground }}>{matchNote(match, sides)}</T>
      {isPlaying(match) && <Quiet matchId={match.id} />}
      {mayScore && !over ? <Button testID="score-match" wide icon={Radio} label={match.status === "scheduled" ? "Start scoring" : "Score this match"} onPress={() => go(`/matches/${match.id}/score`)} /> : null}
    </Card>
  );
}

/** Only when no ball came for some minutes, or the line is down: a pause in play is not a frozen page. */
function Quiet({ matchId }: { matchId: string }) {
  const { status, loaded, lastChange } = useLiveState(matchId);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);
  const down = loaded && (status === "connecting" || status === "error");
  const said = down ? "Reconnecting…" : quietSince(lastChange?.at, now);
  return said ? <T v="small" c="muted" accessibilityLiveRegion={down ? "polite" : "none"}>{said}</T> : null;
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

/** The balls of the innings in play, felt on whichever tab is open. */
function Follow({ match }: { match: Match }) {
  const log = useMatchBallLogQuery(match.id);
  const inn = inningsInPlayOf(match);
  useBallFeel(((log.data ?? []) as unknown as LoggedBall[]).filter((b) => b.innings_id === inn?.id), log.data !== undefined);
  return null;
}
