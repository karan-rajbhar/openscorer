import type { UseQueryResult } from "@tanstack/react-query";
import { router, useLocalSearchParams, useScrollToTop } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeptFresh } from "@/data/in-front";
import { partsMs, SLOW_MS, type useNames } from "@/data/list-query";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Divider } from "@/ui/card";
import { SearchField } from "@/ui/field";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { ScreenTitle, usePull, useTabInsets } from "@/ui/screen";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { withoutTheirs } from "~/lib/blocks/hide";
import { useBlocked } from "~/lib/blocks/use-blocks";
import { textHas } from "~/lib/utils";

const PAUSE_MS = 250;
/** Enough letters to search by. */
const isWord = (typed: string) => typed.trim().length >= 2;

/** What is looked for: typed here, or by the link that opened the page (`?q=`), also when it was open already. */
export function useWords() {
  const { q = "" } = useLocalSearchParams<{ q?: string }>();
  const [typed, setTyped] = useState(q);
  const [asked, setAsked] = useState(q);
  const [link, setLink] = useState(q);
  if (link !== q) {
    setLink(q);
    if (q) { setTyped(q); setAsked(q); }
  }
  useEffect(() => {
    const t = setTimeout(() => setAsked(typed), PAUSE_MS);
    return () => clearTimeout(t);
  }, [typed]);
  const onType = (words: string) => {
    setTyped(words);
    // The link is answered: the same one may come again.
    if (q) router.setParams({ q: undefined });
  };
  // The box emptied shows everything again at once.
  return { typed, onType, words: isWord(typed) && isWord(asked) ? asked.trim() : "" };
}

interface Named { id: string; name: string; short_name: string | null; logo_url: string | null; created_by?: string | null; owner_id?: string | null }

interface DirectoryProps<R extends Named> {
  /** With a title the page draws its own top (a tab); without, under a bar. */
  title?: string;
  actions?: ReactNode;
  /** "clubs", "teams". */
  what: string;
  icon: LucideIcon;
  look: ReturnType<typeof useWords>;
  from: ReturnType<typeof useNames<R>>;
  /** This person's own, on top. */
  mine: UseQueryResult<R[]>;
  noteOf: (row: R) => string | null | undefined;
  onOpen: (row: R) => void;
  /** Nothing there at all: the way to begin. */
  empty: { note: string; action: string; onAction: () => void };
}

/** Clubs or teams by name: one's own first, then all there are, page by page. A search looks through all of them. */
export function Directory<R extends Named>({ title, actions, what, icon, look, from, mine, noteOf, onOpen, empty }: DirectoryProps<R>) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const tab = useTabInsets();
  const list = useRef<FlatList<R>>(null);
  const { room } = useKeyboardRoom(list);
  useScrollToTop(list);
  const { typed, onType, words } = look;
  const { isPlaceholderData: earlier, errorUpdateCount, fetchStatus } = from;
  // What was shown before stays in sight meanwhile, but it is no answer to this.
  const state = loadState(earlier ? { data: undefined, status: "pending", errorUpdateCount, fetchStatus } : from);
  const own = (mine.data ?? []).filter((r) => !words || textHas(r.name, words));
  // Of what was found, one's own are said once: on top.
  const said = new Set(words ? own.map((r) => r.id) : []);
  const blocked = useBlocked();
  const rows = state === "failed" ? [] : withoutTheirs(from.data?.pages.flatMap((p) => p.rows) ?? [], blocked).filter((r) => !said.has(r.id));
  const { refresh } = useKeptFresh([[from, partsMs(from)], [mine, SLOW_MS]]);
  const pull = usePull(refresh);
  const row = (r: R) => <Row title={r.name} note={noteOf(r)} lead={<Crest name={r.name} short={r.short_name} url={r.logo_url} size={40} />} onPress={() => onOpen(r)} />;
  return (
    <FlatList
      ref={list}
      data={rows}
      keyExtractor={(r) => r.id}
      renderItem={({ item, index }) => {
        const [first, last] = [index === 0, index === rows.length - 1];
        return (
          <View style={{ backgroundColor: colors.card, overflow: "hidden", borderTopLeftRadius: first ? radius.lg : 0, borderTopRightRadius: first ? radius.lg : 0, borderBottomLeftRadius: last ? radius.lg : 0, borderBottomRightRadius: last ? radius.lg : 0 }}>
            {!first && <Divider inset={68} />}
            {row(item)}
          </View>
        );
      }}
      refreshControl={pull}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={ON_DRAG}
      onEndReachedThreshold={1}
      onEndReached={() => { if (from.hasNextPage && !from.isFetchingNextPage) void from.fetchNextPage(); }}
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, paddingTop: title ? inset.top + 12 : 8, paddingBottom: Math.max((title ? tab : inset).bottom, room) + 32, width: "100%", maxWidth: 720, alignSelf: "center" }}
      ListHeaderComponent={
        <View style={{ gap: 12, paddingBottom: 12 }}>
          {title ? <ScreenTitle title={title} actions={actions} /> : null}
          <SearchField value={typed} onChange={onType} placeholder={`Name of a ${what.replace(/s$/, "")}`} />
          {own.length > 0 && (
            <>
              <SectionTitle title={`My ${what}`} />
              <List>{own.map((r) => <View key={r.id}>{row(r)}</View>)}</List>
              {rows.length > 0 || state === "loading" ? <SectionTitle title={words ? `Other ${what}` : `All ${what}`} /> : null}
            </>
          )}
        </View>
      }
      ListEmptyComponent={
        state === "loading" ? <View style={{ gap: 8 }}>{[1, 2, 3, 4, 5, 6].map((n) => <Bone key={n} height={60} />)}</View>
        : state === "failed" ? <CouldNotLoad what={what} error={from.error} onRetry={() => void from.refetch()} />
        : own.length ? undefined
        : words ? <Empty icon={icon} title={`Nothing found for "${words}"`} note="Try a shorter name." />
        : <Empty icon={icon} title={`No ${what} yet`} {...empty} />
      }
      ListFooterComponent={
        words && !earlier && from.data?.pages[0]?.cut ? <T v="small" c="muted" center style={{ paddingTop: 16 }}>There are more. Type more of the name.</T>
        : from.isFetchNextPageError ? <Button look="soft" label="Try again" onPress={() => void from.fetchNextPage()} style={{ alignSelf: "center", marginTop: 16 }} />
        : from.isFetchingNextPage ? <ActivityIndicator color={colors.brand} style={{ marginTop: 16 }} /> : undefined
      }
    />
  );
}
