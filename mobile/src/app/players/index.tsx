import { useLocalSearchParams } from "expo-router";
import { UserX } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeptFresh } from "@/data/in-front";
import { partsMs } from "@/data/list-query";
import { isWord, usePlayers, type PlayerRow } from "@/data/player";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Divider } from "@/ui/card";
import { SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { usePull } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { withoutThem } from "~/lib/blocks/hide";
import { useBlocked } from "~/lib/blocks/use-blocks";

const PAUSE_MS = 250;

/** Everybody, or who is asked for: here, or by the link (`?q=`). */
export default function Players() {
  const { q = "" } = useLocalSearchParams<{ q?: string }>();
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const list = useRef<FlatList<PlayerRow>>(null);
  const { room } = useKeyboardRoom(list);
  const [typed, setTyped] = useState(q);
  const [asked, setAsked] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => setAsked(typed), PAUSE_MS);
    return () => clearTimeout(t);
  }, [typed]);
  // The box emptied shows everybody again at once.
  const words = isWord(typed) && isWord(asked) ? asked.trim() : "";
  const players = usePlayers(words);
  const { isPlaceholderData: earlier, errorUpdateCount, fetchStatus } = players;
  // What was shown before stays in sight meanwhile, but it is no answer to this.
  const state = loadState(earlier ? { data: undefined, status: "pending", errorUpdateCount, fetchStatus } : players);
  const blocked = useBlocked();
  const rows = state === "failed" ? [] : withoutThem(players.data?.pages.flatMap((p) => p.rows) ?? [], blocked);
  const { refresh } = useKeptFresh([[players, partsMs(players)]]);
  const pull = usePull(refresh);
  return (
    <FlatList
      ref={list}
      data={rows}
      keyExtractor={(p) => p.id}
      renderItem={({ item: p, index }) => {
        const [first, last] = [index === 0, index === rows.length - 1];
        return (
          <View style={{ backgroundColor: colors.card, overflow: "hidden", borderTopLeftRadius: first ? radius.lg : 0, borderTopRightRadius: first ? radius.lg : 0, borderBottomLeftRadius: last ? radius.lg : 0, borderBottomRightRadius: last ? radius.lg : 0 }}>
            {!first && <Divider inset={68} />}
            <Row title={p.full_name} note={p.username ? `@${p.username}` : null} lead={<Avatar name={p.full_name} url={p.avatar_url} size={40} />} onPress={() => go(`/players/${p.id}`)} />
          </View>
        );
      }}
      refreshControl={pull}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={ON_DRAG}
      onEndReachedThreshold={1}
      onEndReached={() => { if (players.hasNextPage && !players.isFetchingNextPage) void players.fetchNextPage(); }}
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: Math.max(inset.bottom, room) + 32, width: "100%", maxWidth: 720, alignSelf: "center" }}
      ListHeaderComponent={<View style={{ paddingBottom: 12 }}><SearchField value={typed} onChange={setTyped} placeholder="Name or @username" /></View>}
      ListEmptyComponent={
        state === "loading" ? <View style={{ gap: 8 }}>{[1, 2, 3, 4, 5, 6].map((n) => <Bone key={n} height={56} />)}</View>
        : state === "failed" ? <CouldNotLoad what="players" error={players.error} onRetry={() => void players.refetch()} />
        : words ? <Empty icon={UserX} title={`Nobody found for "${words}"`} note="Try a shorter name, or their @username." />
        : <Empty icon={UserX} title="No players yet" note="Everybody who signs in or is added to a team is here." />
      }
      ListFooterComponent={
        words && !earlier && players.data?.pages[0]?.cut ? <T v="small" c="muted" center style={{ paddingTop: 16 }}>There are more. Type more of the name.</T>
        : players.isFetchNextPageError ? <Button look="soft" label="Try again" onPress={() => void players.fetchNextPage()} style={{ alignSelf: "center", marginTop: 16 }} />
        : players.isFetchingNextPage ? <ActivityIndicator color={colors.brand} style={{ marginTop: 16 }} /> : undefined
      }
    />
  );
}
