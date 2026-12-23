import { useLocalSearchParams, useScrollToTop } from "expo-router";
import { CalendarDays, Plus, UserRound } from "lucide-react-native";
import { useMemo, useRef, useState } from "react";
import { FlatList, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { MatchCard } from "@/matches/match-card";
import { filterFrom } from "@/shortcuts/choose";
import { IconButton } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { loadState } from "@/ui/load-state";
import { CouldNotLoad, Empty, MatchCardBone } from "@/ui/states";
import { ScreenTitle, usePull, useTabInsets } from "@/ui/screen";
import { useSwipe } from "@/ui/swipe";
import { Segmented } from "@/ui/tabs";
import { useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { useMatchesQuery, useMyMatchesQuery } from "~/lib/hooks/useMatchQueries";
import { fitsStatus } from "~/lib/match-groups";
import type { Match } from "~/lib/match-types";
import { textHas } from "~/lib/utils";

const STATUS = [
  { value: "all", label: "All" },
  { value: "live", label: "Live" },
  { value: "scheduled", label: "Next" },
  { value: "completed", label: "Results" },
] as const;

const has = (m: Match, q: string) => [m.title, m.team1?.name, m.team2?.name, m.venue].some((v) => textHas(v, q));

export default function Matches() {
  const colors = useColors();
  const inset = useTabInsets();
  const list = useRef<FlatList<Match>>(null);
  const { room } = useKeyboardRoom(list);
  useScrollToTop(list);
  const { user, loading } = useAuth();
  const [whose, setWhose] = useState<"all" | "mine">("all");
  const [status, setStatus] = useState<(typeof STATUS)[number]["value"]>("all");
  const [query, setQuery] = useState("");
  // What a link or a shortcut asks for, until something else is tapped.
  const asked = useLocalSearchParams<{ status?: string; at?: string }>();
  const link = `${asked.status} ${asked.at}`;
  const [followed, setFollowed] = useState("");
  const wanted = filterFrom(asked.status);
  if (wanted && followed !== link) {
    setFollowed(link);
    setWhose(wanted.whose);
    setStatus(wanted.status);
    setQuery("");
  }
  const all = useMatchesQuery({ limit: 100 }, { enabled: whose === "all" });
  const mine = useMyMatchesQuery(whose === "mine" ? user?.id : null);
  const shown = whose === "mine" ? mine : all;
  const matches = useMemo(
    () => (shown.data ?? []).filter((m) => fitsStatus(m.status, status) && has(m, query.trim())),
    [shown.data, status, query],
  );
  const pull = usePull(() => shown.refetch());
  const signIn = whose === "mine" && !user && !loading;
  const swipe = useSwipe({ items: STATUS, value: status, onChange: setStatus });
  return (
    <GestureDetector gesture={swipe.hands}>
      <View style={{ flex: 1 }}>
        <FlatList
          ref={list}
          data={signIn ? [] : matches}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <Animated.View style={swipe.style}><MatchCard match={item} /></Animated.View>}
          refreshControl={pull}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={ON_DRAG}
          style={{ flex: 1, backgroundColor: colors.background }}
          contentContainerStyle={{ padding: 16, paddingTop: inset.top + 12, paddingBottom: Math.max(inset.bottom, room) + 32, gap: 14, width: "100%", maxWidth: 720, alignSelf: "center" }}
          ListHeaderComponent={
            <View style={{ gap: 12 }}>
              <ScreenTitle title="Matches" actions={<IconButton icon={Plus} label="New match" look="soft" onPress={() => go(user ? "/matches/create" : "/sign-in")} />} />
              <Segmented label="Whose matches" value={whose} onChange={setWhose} items={[{ value: "all", label: "All matches" }, { value: "mine", label: "My matches" }]} />
              <SearchField value={query} onChange={setQuery} placeholder="Team, title or ground" />
              <Segmented label="Which matches" value={status} onChange={setStatus} items={STATUS} />
            </View>
          }
          ListEmptyComponent={
            signIn ? (
              <Empty icon={UserRound} title="Sign in to see your matches" note="The ones you started, score or play in." action="Sign in" onAction={() => go("/sign-in")} />
            ) : loadState(shown) === "loading" ? (
              <View style={{ gap: 14 }}><MatchCardBone /><MatchCardBone /><MatchCardBone /></View>
            ) : loadState(shown) === "failed" ? (
              <CouldNotLoad what="matches" error={shown.error} onRetry={() => void shown.refetch()} />
            ) : (
              <Empty
                icon={CalendarDays}
                title={query ? `Nothing found for "${query}"` : status === "live" ? "No match is live now" : "No matches here"}
                note={query ? "Try a shorter name." : undefined}
              />
            )
          }
        />
      </View>
    </GestureDetector>
  );
}
