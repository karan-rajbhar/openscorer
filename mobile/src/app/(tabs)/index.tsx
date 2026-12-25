import type { UseQueryResult } from "@tanstack/react-query";
import { useIsFocused, useScrollToTop } from "expo-router";
import { CalendarPlus, Plus, Radio, Search, Star } from "lucide-react-native";
import { useRef, type ComponentRef, type ReactNode } from "react";
import { FlatList, ScrollView, useWindowDimensions, View } from "react-native";
import { useKept } from "@/claims/kept";
import { OnHome } from "@/claims/on-pages";
import { MINE_MS, useMyClaims, useToAnswer } from "@/data/claims";
import { useKeptFresh, useOpened } from "@/data/in-front";
import { SLOW_MS } from "@/data/list-query";
import { LIVE_MS, useFollowing, useLatest, useLive, useMyMatches, useSoon, useTeamResults, useWho } from "@/data/matches";
import { FirstSteps } from "@/home/first-steps";
import { actOf, actWords, homeParts } from "@/home/home-parts";
import { NewVersion } from "@/home/new-version";
import { RulesAgain } from "@/legal/rules-again";
import { MatchCard } from "@/matches/match-card";
import { MatchRows, MatchRowsBone } from "@/matches/match-rows";
import { NotLoaded } from "@/matches/not-loaded";
import { useScoringNow } from "@/shortcuts/scoring-now";
import { Button, IconButton } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { usePull, useTabInsets } from "@/ui/screen";
import { CouldNotLoad, Empty, MatchCardBone } from "@/ui/states";
import { T, useTextScale } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { useShownMatches } from "~/lib/blocks/use-blocks";
import { runsTeam } from "~/lib/claims/on-device";
import type { Match } from "~/lib/match-types";

const greeting = (hour: number) => (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

/** The Matches tab, on one of its tabs. */
const seeAll = (status: string) => () => go(`/matches?status=${status}&at=${Date.now()}`);

/** What is on, what is next for me and for those I follow, and what I missed. */
export default function Home() {
  const colors = useColors();
  const inset = useTabInsets();
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(page);
  const { user, loading } = useAuth();
  const scoring = useScoringNow();
  const opened = useOpened();
  const live = useLive(opened);
  const soon = useSoon(opened);
  const latest = useLatest(opened);
  const { who, teams } = useWho(opened);
  const mine = useMyMatches(who, "scheduled", opened);
  const feed = useFollowing(opened);
  // Theirs, should everybody's have left them out.
  const near = [...new Set([...(who?.teamIds ?? []), ...(feed.data?.teamIds ?? [])])];
  const missed = Boolean(latest.data) && !teams.isPending && !feed.isPending && !latest.data!.some((m) => near.includes(m.team1_id) || near.includes(m.team2_id));
  const ofTeams = useTeamResults(near, opened && missed);
  const { runs } = useKept(user?.id ?? "");
  // Who only scores may run teams and be in none of their squads.
  const asks = useToAnswer(opened && Boolean(who && (who.teamIds.length || runs || runsTeam(who.id))));
  const { query: claims } = useMyClaims(useIsFocused());

  const { refresh, now } = useKeptFresh([
    [live, LIVE_MS], [soon, SLOW_MS], [latest, SLOW_MS], [teams, SLOW_MS], [mine, SLOW_MS], [feed, SLOW_MS], [ofTeams, SLOW_MS], [asks, SLOW_MS], [claims, MINE_MS],
  ]);
  const pull = usePull(refresh);

  const shown = useShownMatches(who?.teamIds);
  const parts = homeParts({
    live: shown(live.data ?? []), mine: mine.matches, soon: shown(soon.data ?? []), latest: shown(latest.data ?? []), ofTeams: shown(ofTeams.data ?? []), who,
    feed: feed.data ? { ...feed.data, upcoming: shown(feed.data.upcoming as unknown as Match[]) as unknown as typeof feed.data.upcoming } : null,
  }, now);
  const act = actOf(user?.id, scoring, parts.live, mine.matches, now);
  // Beside its text are the page's edges, the round button, its own edges and its icon.
  const room = (Math.min(useWindowDimensions().width, COLUMN.maxWidth) - 158) / useTextScale();
  const make = () => go(user ? "/matches/create" : "/sign-in");
  const everybodys = [live, soon, latest].map(loadState);
  const nothing = everybodys.every((s) => s === "ready") && !live.data!.length && !soon.data!.length && !latest.data!.length;
  return (
    <ScrollView ref={page} style={{ flex: 1, backgroundColor: colors.background }} refreshControl={pull} contentContainerStyle={{ paddingTop: inset.top + 12, paddingBottom: inset.bottom + 32, gap: 16 }}>
      <View style={[COLUMN, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
        <View style={{ flex: 1 }}>
          <T v="small" c="muted">{greeting(now.getHours())}</T>
          <T v="title" numberOfLines={1} maxFontSizeMultiplier={1.15} accessibilityRole="header">{user?.user_metadata.full_name?.split(" ")[0] ?? "OpenScorer"}</T>
        </View>
        <IconButton icon={Search} label="Search" look="outline" onPress={() => go("/search")} />
      </View>
      {everybodys[0] === "loading" ? <View style={COLUMN}><MatchCardBone /></View> : <Live matches={parts.live} />}
      <View style={[COLUMN, { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }]}>
        {act ? (
          <>
            <Button testID="score-now" wide icon={Radio} label={actWords(act.label, room)} onPress={() => go(act.path)} style={{ flex: 1 }} />
            <IconButton icon={Plus} label="Start a match" look="soft" size={50} onPress={make} />
          </>
        ) : <Button label="Start a match" icon={Plus} onPress={make} />}
        {!user && !loading && <Button label="Sign in" look="outline" onPress={() => go("/sign-in")} />}
      </View>
      <View style={[COLUMN, { gap: 16 }]}>
        <NewVersion />
        {user ? <RulesAgain uid={user.id} /> : null}
        {who ? <OnHome uid={who.id} asks={asks.data ?? []} alone={!who.teamIds.length} /> : null}
        {who ? <FirstSteps key={`${who.id} ${who.teamIds}`} who={who} /> : null}
        {everybodys.every((s) => s === "failed") ? (
          <CouldNotLoad what="matches" error={live.error ?? "offline"} onRetry={() => void refresh()} />
        ) : nothing && !mine.matches.length ? (
          <Empty icon={CalendarPlus} title="No matches yet" note="Start one and score it ball by ball. People can follow it live." />
        ) : (
          <>
            {everybodys[0] === "failed" ? <NotLoaded what="the live matches" error={live.error} onRetry={() => void live.refetch()} /> : null}
            {user ? (
              <>
                <Section title="Your matches" what="your matches" from={who ? mine : teams} onAll={seeAll("mine")}>
                  {parts.today ? <MatchCard match={parts.today} /> : null}
                  {parts.next.length ? <MatchRows matches={parts.next} /> : null}
                </Section>
                {parts.late.length ? (
                  <Section title="Not started" onAll={parts.moreLate ? seeAll("mine") : undefined}><MatchRows matches={parts.late} /></Section>
                ) : null}
                <Section title="Following" what="what you follow" from={feed}>
                  {feed.data && !feed.data.targets.length ? (
                    <List><Row icon={Star} title="Follow a team or a player" note="Tap the star on their page. Their matches are then here." onPress={() => go("/search")} /></List>
                  ) : parts.following.length ? <MatchRows matches={parts.following} />
                    : parts.quiet ? <T c="muted">Nothing is planned yet for what you follow.</T> : null}
                </Section>
              </>
            ) : null}
            <Section title="Next" what="the next matches" from={soon} onAll={seeAll("scheduled")}>
              {parts.others.length ? <MatchRows matches={parts.others} /> : null}
            </Section>
            <Section title="Results" what="the results" from={latest} onAll={seeAll("completed")}>
              {parts.results.length ? <MatchRows matches={parts.results} /> : null}
            </Section>
          </>
        )}
      </View>
    </ScrollView>
  );
}

/** How wide it all is on a tablet, and where that starts. */
const COLUMN = { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 16 } as const;
const edgeOf = (width: number) => Math.max(0, (width - COLUMN.maxWidth) / 2) + 16;

/** Room for the cards' shadow, which a sideways list would cut off. */
const SHADOW = 16;

/** One beside the other. Only those near the finger are drawn, and only they follow their ball by ball. */
function Live({ matches }: { matches: Match[] }) {
  const { width } = useWindowDimensions();
  if (!matches.length) return null;
  const card = Math.min(width - 32 - (matches.length > 1 ? 24 : 0), 460);
  return (
    <FlatList
      horizontal
      data={matches}
      keyExtractor={(m) => m.id}
      renderItem={({ item }) => <View style={{ width: card }}><MatchCard match={item} /></View>}
      initialNumToRender={2}
      windowSize={3}
      showsHorizontalScrollIndicator={false}
      snapToInterval={card + 12}
      decelerationRate="fast"
      style={{ flexGrow: 0, marginVertical: -SHADOW }}
      contentContainerStyle={{ paddingHorizontal: edgeOf(width), paddingVertical: SHADOW, gap: 12 }}
    />
  );
}

/** A part of the page, read by itself: its bones until it is there, away when it has nothing. If it fails the others stay. */
function Section({ title, what = "", from, onAll, children }: {
  title: string; what?: string; onAll?: () => void; children: ReactNode;
  from?: Pick<UseQueryResult, "data" | "status" | "error" | "errorUpdateCount" | "fetchStatus" | "refetch">;
}) {
  const state = from ? loadState(from) : "ready";
  const bare = [children].flat().every((c) => !c);
  if (bare && state !== "loading" && state !== "failed") return null;
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title={title} action={onAll && "See all"} onAction={onAll} />
      {state === "loading" ? <MatchRowsBone rows={2} /> : state === "failed" ? <NotLoaded what={what} error={from?.error} onRetry={() => void from?.refetch()} /> : children}
    </View>
  );
}
