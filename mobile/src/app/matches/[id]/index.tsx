import { useQueryClient } from "@tanstack/react-query";
import { Stack, useIsFocused, useLocalSearchParams } from "expo-router";
import { CircleAlert, Radio, Share2 } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { play } from "@/bridge/haptics";
import { feelOfBall } from "@/feel/patterns";
import { Balls } from "@/matches/balls";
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
import { TabbedPage } from "@/ui/tabbed-page";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { matchFormatLabel, sidesInBattingOrder } from "~/lib/cricket";
import { useLiveState } from "~/lib/hooks/useLiveState";
import { useMatchAdminQuery, useMatchBallLogQuery, useMatchDetailQuery } from "~/lib/hooks/useMatchQueries";
import type { MatchSide } from "~/lib/match-lines";
import { matchTabFrom, matchTabsOf, type MatchTab } from "~/lib/match-tabs";
import { competitionNameOf, type Match } from "~/lib/match-types";

export default function MatchPage() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const queries = useQueryClient();
  const found = useMatchDetailQuery(id, { liveScorecard: true });
  // The tab the link asked for, until another is tapped or asked for.
  const [picked, setPicked] = useState<{ asked?: string; tab: MatchTab }>();
  const shown = picked && picked.asked === tab ? picked.tab : matchTabFrom(tab);
  const refresh = () => Promise.all([found.refetch(), queries.invalidateQueries({ queryKey: ["matchBallLog", id] })]);
  return (
    <Detail<Match> query={found} what="match" icon={CircleAlert} whole>
      {(match) => {
        const tabs = matchTabsOf(match);
        const open = tabs.some((t) => t.value === shown) ? shown : "summary";
        return (
          <>
            <Stack.Screen options={{ title: competitionNameOf(match) || "Match", headerRight: () => <IconButton icon={Share2} label="Share the match" onPress={() => openShare(match)} /> }} />
            {isLive(match) && <Follow match={match} />}
            <TabbedPage head={<Score match={match} />} tabs={tabs} value={open} onChange={(next) => setPicked({ asked: tab, tab: next })} refresh={refresh}>
              {open === "scorecard" ? <Scorecard match={match} /> : open === "balls" ? <Balls match={match} /> : open === "stats" ? <Stats match={match} /> : open === "squads" ? <Squads match={match} /> : <Summary match={match} />}
            </TabbedPage>
          </>
        );
      }}
    </Detail>
  );
}

/** Both sides with their score, how it stands, and the way to score it for who may. */
function Score({ match }: { match: Match }) {
  const colors = useColors();
  const { user } = useAuth();
  const { data: mayScore } = useMatchAdminQuery(match.id, user?.id);
  const sides = sidesInBattingOrder(match) as MatchSide[];
  const over = match.status === "completed" || match.status === "abandoned";
  return (
    <Card style={{ padding: 18, gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <T v="small" c="muted" numberOfLines={1} style={{ flex: 1 }}>{[matchFormatLabel(match), match.venue].filter(Boolean).join(" · ")}</T>
        <StatusChip match={match} />
      </View>
      {sides.map((s) => <SideLine key={s.team.id} side={s} match={match} big />)}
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
