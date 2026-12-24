import { useLocalSearchParams, useScrollToTop } from "expo-router";
import { Plus, Trophy } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useKeptFresh, useOpened } from "@/data/in-front";
import { SLOW_MS } from "@/data/list-query";
import { LISTED, useMyTournaments, useTournaments, useTournamentSearch } from "@/data/tournament";
import { listOf, whenOf, type Part } from "@/tournaments/list";
import { placeOf } from "@/tournaments/page";
import { Button, IconButton } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { ScreenTitle, usePull, useTabInsets } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { withoutTheirs } from "~/lib/blocks/hide";
import { useBlocked } from "~/lib/blocks/use-blocks";

/** One's own first, then what is on, what comes and what was. */
export default function Tournaments() {
  const colors = useColors();
  const inset = useTabInsets();
  const list = useRef<FlatList<Part>>(null);
  const { room } = useKeyboardRoom(list);
  useScrollToTop(list);
  const { user, loading } = useAuth();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  // The words another page looked for, until something else is typed.
  const asked = useLocalSearchParams<{ q?: string; at?: string }>();
  const link = `${asked.q} ${asked.at}`;
  const [followed, setFollowed] = useState("");
  if (asked.q && followed !== link) {
    setFollowed(link);
    setQuery(asked.q);
  }
  const q = query.trim();
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(q), 250);
    return () => clearTimeout(timer);
  }, [q]);
  const opened = useOpened();
  const all = useTournaments(opened);
  const mine = useMyTournaments(opened);
  const found = useTournamentSearch(settled);
  const { refresh } = useKeptFresh([[all, SLOW_MS], [mine, SLOW_MS]]);
  const further = q.length > 1;
  const looking = further && (q !== settled || found.isLoading);
  // Shown at once, the list would jump when one's own come on top of it.
  const state = loading || mine.loading ? "loading" : loadState(all);
  const blocked = useBlocked();
  const parts = state === "loading" ? [] : listOf({ all: withoutTheirs(all.data ?? [], blocked), mine: mine.rows, found: further && q === settled ? withoutTheirs(found.data ?? [], blocked) : [], q, open });
  const failed = state === "failed" ? { query: all, what: "tournaments" } : further && (found.isError || found.isPaused) ? { query: found, what: "older tournaments" } : null;
  const sorry = failed ? <CouldNotLoad what={failed.what} error={failed.query.error ?? new Error("offline")} onRetry={() => void failed.query.refetch()} /> : undefined;
  const make = () => go(user ? "/tournaments/create" : "/sign-in");
  return (
    <FlatList
      ref={list}
      data={parts}
      keyExtractor={(p) => p.title}
      renderItem={({ item }) => <Listed part={item} onAll={() => setOpen(true)} />}
      refreshControl={usePull(refresh)}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={ON_DRAG}
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, paddingTop: inset.top + 12, paddingBottom: Math.max(inset.bottom, room) + 32, gap: 16, width: "100%", maxWidth: 720, alignSelf: "center" }}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <ScreenTitle title="Tournaments" actions={<IconButton icon={Plus} label="New tournament" look="soft" onPress={make} />} />
          <SearchField value={query} onChange={setQuery} placeholder="Tournament or ground" />
        </View>
      }
      ListEmptyComponent={
        state === "loading" ? <View style={{ gap: 10 }}>{[1, 2, 3, 4, 5, 6].map((n) => <Bone key={n} height={62} round={radius.lg} />)}</View>
        : looking ? undefined
        : sorry ? sorry
        : q ? <Empty icon={Trophy} title={`Nothing found for "${q}"`} note="Try a shorter name." />
        : <Empty icon={Trophy} title="No tournaments yet" note="A league or a cup: its matches, its table and who leads, in one place." action="Make the first one" onAction={make} />
      }
      ListFooterComponent={
        looking ? <ActivityIndicator color={colors.brand} />
        : parts.length === 0 ? undefined
        : sorry ? sorry
        : !q && (all.data?.length ?? 0) >= LISTED ? <T v="small" c="muted" center>Looking for an older one? Type its name above.</T> : undefined
      }
    />
  );
}

function Listed({ part: { title, data, more }, onAll }: { part: Part; onAll: () => void }) {
  return (
    <View style={{ gap: 8 }}>
      <T v="label" c="muted" accessibilityRole="header">{title}</T>
      <List>
        {data.map((t) => (
          <Row
            key={t.id} testID={`tournament-${t.name}`} title={t.name} note={placeOf(t) || null} onPress={() => go(`/tournaments/${t.id}`)}
            end={title === "Mine" && whenOf(t) === "Now" ? <View><Chip label="Now" tone="soft" /></View> : undefined}
          />
        ))}
      </List>
      {more ? <Button wide look="soft" label={`${more} more of mine`} onPress={onAll} /> : null}
    </View>
  );
}
