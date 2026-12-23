import { useLocalSearchParams } from "expo-router";
import { UserX } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFoundPlayers, usePlayers } from "@/data/player";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Divider } from "@/ui/card";
import { SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { usePull } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";

const PAUSE_MS = 250;

/** Everybody, or who is asked for: here, or by the link (`?q=`). */
export default function Players() {
  const { q = "" } = useLocalSearchParams<{ q?: string }>();
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const [typed, setTyped] = useState(q);
  const [asked, setAsked] = useState(q.trim());
  const now = typed.trim();
  useEffect(() => {
    const t = setTimeout(() => setAsked(now), PAUSE_MS);
    return () => clearTimeout(t);
  }, [now]);
  const all = usePlayers();
  const found = useFoundPlayers(asked);
  // From two letters on; the box emptied shows everybody again at once.
  const long = (words: string) => words.replace(/^@/, "").length >= 2;
  const searching = long(now) && long(asked);
  const from = searching ? found : all;
  const state = loadState(from);
  const everybody = all.data?.pages.flatMap((p) => p.rows) ?? [];
  const rows = !searching ? everybody : (found.data?.rows ?? (state === "loading" ? everybody : []));
  // What is there is the last search's answer, not yet this one's.
  const waiting = state === "loading" || (searching && found.isPlaceholderData);
  const pull = usePull(from.refetch);
  return (
    <FlatList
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
      onEndReachedThreshold={1}
      onEndReached={() => { if (!searching && all.hasNextPage && !all.isFetchingNextPage) void all.fetchNextPage(); }}
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: inset.bottom + 32, width: "100%", maxWidth: 720, alignSelf: "center" }}
      ListHeaderComponent={<View style={{ paddingBottom: 12 }}><SearchField value={typed} onChange={setTyped} placeholder="Name or @username" /></View>}
      ListEmptyComponent={
        waiting ? <View style={{ gap: 8 }}>{[1, 2, 3, 4, 5, 6].map((n) => <Bone key={n} height={56} />)}</View>
        : state === "failed" ? <CouldNotLoad what="players" error={from.error} onRetry={() => void from.refetch()} />
        : searching ? <Empty icon={UserX} title={`Nobody found for "${asked}"`} note="Try a shorter name, or their @username." />
        : <Empty icon={UserX} title="No players yet" note="Everybody who signs in or is added to a team is here." />
      }
      ListFooterComponent={
        searching ? (found.data?.cut && !waiting ? <T v="small" c="muted" center style={{ paddingTop: 16 }}>There are more. Type more of the name.</T> : undefined)
        : all.isFetchNextPageError ? <Button look="soft" label="Try again" onPress={() => void all.fetchNextPage()} style={{ alignSelf: "center", marginTop: 16 }} />
        : all.isFetchingNextPage ? <ActivityIndicator style={{ marginTop: 16 }} /> : undefined
      }
    />
  );
}
