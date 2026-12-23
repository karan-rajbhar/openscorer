import type { UseQueryResult } from "@tanstack/react-query";
import { useScrollToTop } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import { useRef, useState, type ReactElement, type ReactNode } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { textHas } from "~/lib/utils";
import { SearchField } from "./field";
import { ON_DRAG, useKeyboardRoom } from "./keyboard-room";
import { loadState } from "./load-state";
import { ScreenTitle, usePull, useTabInsets } from "./screen";
import { CouldNotLoad, Empty, MatchCardBone } from "./states";
import { useColors } from "./theme";

interface ListPageProps<R> {
  /** With a title the page draws its own top (a tab); without, under a bar. */
  title?: string;
  actions?: ReactNode;
  from: Pick<UseQueryResult<R[]>, "data" | "status" | "error" | "errorUpdateCount" | "fetchStatus" | "refetch">;
  what: string;
  icon: LucideIcon;
  search: string;
  textOf: (row: R) => (string | null | undefined)[];
  keyOf: (row: R) => string;
  render: (row: R) => ReactElement;
}

/** A searchable list of teams, clubs, players or tournaments. */
export function ListPage<R>({ title, actions, from, what, icon, search, textOf, keyOf, render }: ListPageProps<R>) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const tab = useTabInsets();
  const list = useRef<FlatList<R>>(null);
  const { room } = useKeyboardRoom(list);
  useScrollToTop(list);
  const [query, setQuery] = useState("");
  const q = query.trim();
  const shown = (from.data ?? []).filter((r) => !q || textOf(r).some((v) => textHas(v, q)));
  const state = loadState(from);
  const pull = usePull(from.refetch);
  return (
    <FlatList
      ref={list}
      data={shown}
      keyExtractor={keyOf}
      renderItem={({ item }) => render(item)}
      refreshControl={pull}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={ON_DRAG}
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, paddingTop: title ? inset.top + 12 : 8, paddingBottom: Math.max((title ? tab : inset).bottom, room) + 32, gap: 12, width: "100%", maxWidth: 720, alignSelf: "center" }}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          {title ? <ScreenTitle title={title} actions={actions} /> : null}
          <SearchField value={query} onChange={setQuery} placeholder={search} />
        </View>
      }
      ListEmptyComponent={
        state === "loading" ? <View style={{ gap: 12 }}><MatchCardBone /><MatchCardBone /></View>
        : state === "failed" ? <CouldNotLoad what={what} error={from.error} onRetry={() => void from.refetch()} />
        : <Empty icon={icon} title={q ? `Nothing found for "${q}"` : `No ${what} yet`} />
      }
    />
  );
}
