import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePull } from "./screen";
import { Swipe } from "./swipe";
import { Tabs } from "./tabs";
import { useColors } from "./theme";

interface TabbedPageProps<V extends string> {
  /** What scrolls away: the score, a club's name. */
  head: ReactNode;
  tabs: readonly { value: V; label: string }[];
  value: V;
  onChange: (value: V) => void;
  refresh: () => Promise<unknown>;
  children: ReactNode;
}

/**
 * A page of tabs, as the match page: the top scrolls away, the tabs stay, and
 * a finger along the page opens the next one.
 */
export function TabbedPage<V extends string>({ head, tabs, value, onChange, refresh, children }: TabbedPageProps<V>) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(0);
  const [room, setRoom] = useState({ page: 0, head: 0, tabs: 0 });
  // Each tab from its top: the head scrolled away stays away.
  const open = (next: V) => {
    onChange(next);
    if (scrolled.current > room.head) page.current?.scrollTo({ y: room.head, animated: false });
  };
  return (
    <ScrollView
      ref={page}
      style={{ flex: 1, backgroundColor: colors.background }}
      refreshControl={usePull(refresh)}
      stickyHeaderIndices={[1]}
      scrollEventThrottle={32}
      keyboardShouldPersistTaps="handled"
      onScroll={(e) => { scrolled.current = e.nativeEvent.contentOffset.y; }}
      onLayout={(e) => { const { height } = e.nativeEvent.layout; setRoom((r) => ({ ...r, page: height })); }}
      contentContainerStyle={{ paddingBottom: inset.bottom + 32 }}
    >
      <View onLayout={(e) => { const { height } = e.nativeEvent.layout; setRoom((r) => ({ ...r, head: height })); }} style={{ padding: 16, paddingTop: 4, width: "100%", maxWidth: 720, alignSelf: "center" }}>
        {head}
      </View>
      <View onLayout={(e) => { const { height } = e.nativeEvent.layout; setRoom((r) => ({ ...r, tabs: height })); }} style={{ backgroundColor: colors.background }}>
        <Tabs items={tabs} value={value} onChange={open} />
      </View>
      {/* As high as the screen: a short tab can be swiped anywhere, and keeps its place under the tabs. */}
      <Swipe items={tabs} value={value} onChange={open} style={{ minHeight: Math.max(0, room.page - room.tabs - inset.bottom - 32), padding: 16, gap: 14, width: "100%", maxWidth: 720, alignSelf: "center" }}>
        {children}
      </Swipe>
    </ScrollView>
  );
}
