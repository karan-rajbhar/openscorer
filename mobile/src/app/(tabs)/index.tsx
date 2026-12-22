import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Plus, Search } from "lucide-react-native";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MatchCard } from "@/matches/match-card";
import { Button, IconButton } from "@/ui/button";
import { go } from "@/ui/go";
import { SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Empty, CouldNotLoad, MatchCardBone } from "@/ui/states";
import { usePull } from "@/ui/screen";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { getMyUpcomingMatches } from "~/app/dashboard/actions";
import { useAuth } from "~/lib/auth";
import { useMatchesQuery } from "~/lib/hooks/useMatchQueries";
import { matchGroupsOf } from "~/lib/match-groups";
import type { Match } from "~/lib/match-types";

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** Live matches first, one beside the other; then what is mine, then results. */
/** Room for the cards' shadow, which a sideways list would cut off. */
const SHADOW = 16;

export default function Home() {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const queries = useQueryClient();
  const all = useMatchesQuery({ limit: 40 });
  const mine = useQuery({
    queryKey: ["myUpcoming", user?.id ?? ""],
    queryFn: async () => ((await getMyUpcomingMatches()) ?? []) as unknown as Match[],
    enabled: Boolean(user),
  });
  const pull = usePull(() => queries.invalidateQueries());
  const groups = matchGroupsOf(all.data ?? []);
  const upcoming = mine.data?.length ? mine.data : groups.upcoming;
  const first = user?.user_metadata.full_name?.split(" ")[0];
  const cardWidth = Math.min(width - 32 - (groups.live.length > 1 ? 24 : 0), 460);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} refreshControl={pull} contentContainerStyle={{ paddingBottom: inset.bottom + 32 }}>
      <View style={{ experimental_backgroundImage: `linear-gradient(135deg, ${colors.wash1}, ${colors.wash2}, ${colors.wash3})`, paddingTop: inset.top + 12, paddingBottom: 20, gap: 16, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 }}>
          <View style={{ flex: 1 }}>
            <T v="small" c="boardMuted">{greeting()}</T>
            <T v="title" numberOfLines={1} accessibilityRole="header">{first ?? "OpenScorer"}</T>
          </View>
          <IconButton icon={Search} label="Search" look="outline" onPress={() => go("/search")} />
        </View>
        {groups.live.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardWidth + 12} decelerationRate="fast" style={{ marginVertical: -SHADOW }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: SHADOW, gap: 12 }}>
            {groups.live.map((m) => (
              <View key={m.id} style={{ width: cardWidth }}><MatchCard match={m} /></View>
            ))}
          </ScrollView>
        ) : null}
        <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16 }}>
          <Button label="Start a match" icon={Plus} onPress={() => go(user ? "/matches/create" : "/sign-in")} />
          {!user && <Button label="Sign in" look="outline" onPress={() => go("/sign-in")} />}
        </View>
      </View>
      <View style={{ padding: 16, gap: 14, width: "100%", maxWidth: 720, alignSelf: "center" }}>
        {loadState(all) === "loading" ? (
          <><MatchCardBone /><MatchCardBone /></>
        ) : loadState(all) === "failed" ? (
          <CouldNotLoad what="matches" onRetry={() => void all.refetch()} />
        ) : !all.data?.length ? (
          <Empty icon={CalendarPlus} title="No matches yet" note="Start one and score it ball by ball. People can follow it live." />
        ) : (
          <>
            {upcoming.length > 0 && (
              <>
                <SectionTitle title={mine.data?.length ? "Your next matches" : "Upcoming"} action="See all" onAction={() => go("/matches")} />
                {upcoming.slice(0, 4).map((m) => <MatchCard key={m.id} match={m} />)}
              </>
            )}
            {groups.results.length > 0 && (
              <>
                <SectionTitle title="Results" action="See all" onAction={() => go("/matches")} />
                {groups.results.slice(0, 6).map((m) => <MatchCard key={m.id} match={m} />)}
              </>
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}
