import { useLocalSearchParams, useScrollToTop } from "expo-router";
import { CalendarDays, Plus, UserRound } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useKeptFresh } from "@/data/in-front";
import { searchState, useMatchSearch } from "@/data/matches";
import { useSettled } from "@/data/use-settled";
import { foundOf, foundSaid, inRows, partsOf, type Foot, type Of, type Part, type Tab } from "@/matches/list-parts";
import { MatchCard } from "@/matches/match-card";
import { MatchRows, MatchRowsBone } from "@/matches/match-rows";
import { NotLoaded } from "@/matches/not-loaded";
import { useTabLists } from "@/matches/tab-lists";
import { filterFrom } from "@/shortcuts/choose";
import { Button, IconButton } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { SectionTitle } from "@/ui/list";
import { usePull, useTabInsets } from "@/ui/screen";
import { CouldNotLoad, Empty } from "@/ui/states";
import { useSwipe } from "@/ui/swipe";
import { Tabs } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";

const TABS: readonly { value: Tab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "mine", label: "Mine" },
  { value: "live", label: "Live" },
  { value: "scheduled", label: "Next" },
  { value: "completed", label: "Results" },
];

const NOTHING: Record<Tab, string> = {
  all: "No matches yet",
  mine: "No matches of yours yet",
  live: "No match is live now",
  scheduled: "No match is planned",
  completed: "No results yet",
};
const WHAT: Record<Of, string> = { live: "the live matches", next: "the next matches", over: "the results" };

/** Found at first, and how many more for each "Show more". */
const FOUND = 20;
const MORE_FOUND = 40;

/** What is on, what comes and what was, of everybody or one's own. Words typed look through all matches there are. */
export default function Matches() {
  const colors = useColors();
  const inset = useTabInsets();
  const list = useRef<FlatList<Part>>(null);
  const { room } = useKeyboardRoom(list);
  useScrollToTop(list);
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<Tab>("all");
  const [everyNext, setEveryNext] = useState(false);
  const [typed, setTyped] = useState("");
  const choose = (to: Tab) => {
    setTab(to);
    setEveryNext(false);
  };
  // What a link or a shortcut asks for, until something else is tapped.
  const asked = useLocalSearchParams<{ status?: string; q?: string; at?: string }>();
  const link = `${asked.status} ${asked.q} ${asked.at}`;
  const [followed, setFollowed] = useState("");
  const wanted = filterFrom(asked.status);
  if ((wanted || asked.q) && followed !== link) {
    setFollowed(link);
    if (wanted) choose(wanted.whose === "mine" ? "mine" : wanted.status);
    setTyped(asked.q ?? "");
  }
  useEffect(() => list.current?.scrollToOffset({ offset: 0, animated: false }), [tab, link]);

  const q = typed.trim();
  const searching = q.length >= 2;
  const words = useSettled(searching ? q : "");
  const [grown, setGrown] = useState({ words: "", length: FOUND });
  const length = grown.words === words ? grown.length : FOUND;
  const found = useMatchSearch(words, length);
  const state = words === q ? searchState(found) : "loading";
  const answer = state === "ready" ? found.data : undefined;

  const { lists, loaded, error, more, again, shown, refresh, now } = useTabLists(tab);
  const search = useKeptFresh([[found, Infinity]]);
  const hits = searching ? shown(foundOf(answer ? loaded : [...loaded, ...(found.data ?? [])], answer ?? [], q, now)) : [];
  const others = answer !== undefined && answer.length >= length;
  const parts = searching ? inRows(hits, false) : partsOf(tab, lists, everyNext, now);
  const states = Object.values(lists).map((l) => l.state);
  const signedOut = tab === "mine" && !user && !loading;

  const pull = usePull(searching ? search.refresh : refresh);
  const swipe = useSwipe({ items: searching ? [] : TABS, value: tab, onChange: choose });
  const make = () => go(user ? "/matches/create" : "/sign-in");
  const view = (part: Part) => {
    switch (part.kind) {
      case "card": return <MatchCard match={part.match} />;
      case "title": return <SectionTitle title={part.title} action={part.all ? "See all" : undefined} onAction={() => (tab === "all" ? choose("scheduled") : setEveryNext(true))} />;
      case "rows": return <MatchRows matches={part.matches} headings={part.heading} dated={searching} />;
      case "wait": return <MatchRowsBone />;
      case "failed": return <NotLoaded what={WHAT[part.of]} error={error} onRetry={again} />;
      case "foot": return <Below of={part.of} foot={part.foot} onMore={() => more(part.of)} />;
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: inset.top }}>
      {/* Not in the list: a finger along them slides them, along the list it turns the page. A search is of all matches, so it takes their place. */}
      <View style={{ paddingVertical: 6 }}>
        {searching ? (
          <View accessible accessibilityLiveRegion="polite" style={{ minHeight: 42, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, width: "100%", maxWidth: 720, alignSelf: "center" }}>
            {state === "loading" ? <ActivityIndicator color={colors.brand} /> : null}
            <T v="label" c="muted" style={{ flexShrink: 1 }}>{foundSaid(state, hits.length, others)}</T>
          </View>
        ) : <Tabs items={TABS} value={tab} onChange={choose} />}
      </View>
      <GestureDetector gesture={swipe.hands}>
        <View style={{ flex: 1 }}>
          <FlatList
            ref={list}
            data={signedOut && !searching ? [] : parts}
            keyExtractor={(part) => part.key}
            renderItem={({ item }) => <Animated.View style={swipe.style}>{view(item)}</Animated.View>}
            refreshControl={pull}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={ON_DRAG}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: Math.max(inset.bottom, room) + 32, gap: 12, width: "100%", maxWidth: 720, alignSelf: "center" }}
            ListHeaderComponent={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ flex: 1 }}><SearchField value={typed} onChange={setTyped} placeholder="Search all matches" /></View>
                <IconButton icon={Plus} label="New match" look="soft" onPress={make} />
              </View>
            }
            ListEmptyComponent={
              searching ? (
                answer ? <Empty icon={CalendarDays} title={`Nothing found for "${q}"`} note="Matches are found by their teams or their title." action="Look for a team or a player" onAction={() => go(`/search?q=${encodeURIComponent(q)}`)} /> : undefined
              ) : signedOut ? (
                <Empty icon={UserRound} title="Sign in to see your matches" note="The ones you start, score or play in." action="Sign in" onAction={() => go("/sign-in")} />
              ) : states.includes("loading") ? (
                <MatchRowsBone rows={7} />
              ) : states.includes("failed") ? (
                <CouldNotLoad what="matches" error={error ?? "offline"} onRetry={again} />
              ) : tab === "live" ? (
                <Empty icon={CalendarDays} title={NOTHING.live} action="See what is next" onAction={() => choose("scheduled")} />
              ) : (
                <Empty icon={CalendarDays} title={NOTHING[tab]} note={tab === "mine" ? "The ones you start, score or play in are here." : undefined} action="New match" onAction={make} />
              )
            }
            ListFooterComponent={
              !searching ? undefined : state === "failed" ? (
                <NotLoaded what="the other matches" error={found.error} onRetry={() => void found.refetch()} />
              ) : others ? (
                <Button wide look="soft" label="Show more" onPress={() => setGrown({ words, length: length + MORE_FOUND })} />
              ) : undefined
            }
          />
        </View>
      </GestureDetector>
    </View>
  );
}

/** Below a list: more of it, or that there is no more. */
function Below({ of, foot, onMore }: { of: Of; foot: Foot; onMore: () => void }) {
  if (foot === "end") return <T v="small" c="muted" center>{of === "next" ? "Nothing is planned after that." : "There are no older ones."}</T>;
  return (
    <View style={{ gap: 8 }}>
      {foot === "failed" ? <T v="small" c="danger" center>Could not load more.</T> : null}
      <Button testID={`more-${of}`} wide look="soft" busy={foot === "busy"} label={foot === "failed" ? "Try again" : of === "next" ? "Show later" : "Show older"} onPress={onMore} />
    </View>
  );
}
