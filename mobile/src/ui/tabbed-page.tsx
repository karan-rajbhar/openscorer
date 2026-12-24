import { createContext, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Dimensions, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Seen } from "~/lib/over-touch";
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

/** For what lies over a page: where in the window the page can be seen, and who hears of a tap on the rest of it. */
export const OnPage = createContext<{ seen: () => Seen; onTap: (heard: (() => void) | null) => void }>({ seen: () => ({ left: 0, right: Dimensions.get("window").width, top: 0 }), onTap: () => undefined });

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
  const seen = () => {
    let at: Seen = { left: 0, right: 0, top: 0 };
    page.current?.getNativeScrollRef()?.measureInWindow((left, top, wide) => {
      at = { left, right: left + wide, top: top + room.tabs + Math.max(0, room.head - scrolled.current) };
    });
    return at;
  };
  // An iPhone says that a finger was lifted after it scrolled, too.
  const heard = useRef<(() => void) | null>(null);
  const from = useRef(0);
  const onTap = (then: (() => void) | null) => { heard.current = then; };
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
      onTouchStart={() => { from.current = scrolled.current; }}
      onTouchEnd={(e) => { if (!e.defaultPrevented && scrolled.current === from.current) heard.current?.(); }}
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
        <OnPage value={{ seen, onTap }}>{children}</OnPage>
      </Swipe>
    </ScrollView>
  );
}
