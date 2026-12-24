import { Check, UsersRound } from "lucide-react-native";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Keyboard, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "@/bridge/toast";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Dock } from "@/ui/dock";
import { SearchField } from "@/ui/field";
import { go, useBackOnce } from "@/ui/go";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { LeaveGuard } from "@/ui/leave-guard";
import { Row, SectionTitle } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { playersText } from "~/lib/auction/format";
import { categoryOf } from "~/lib/auction/summary";
import type { AuctionCategory } from "~/lib/auction/types";
import { byName } from "~/lib/player-order";
import { partPath } from "../links";
import { undoEnds } from "../sheet-words";
import type { LiveAuction } from "../use-live-auction";
import { choices, leftSaid, putSaid, stuckOf, type Choice, type Group } from "./categories-words";
import { NoCategory } from "./category";
import { useChanges } from "./changes";
import { Lined } from "./lined";
import { NotNow } from "./not-now";
import { whyNotNow } from "./rules-words";

/** Everybody put up, to be ticked for one category and put in it together. */
export function CategoryPlayers({ now, category: id }: { now: LiveAuction; category: string }) {
  const changes = useChanges(now);
  const category = categoryOf(changes.auction.rules, id);
  if (!category) return <NoCategory id={now.id} />;
  if (now.status === "finished") return <Screen><NotNow id={now.id} why={whyNotNow(now, "categories")} /></Screen>;
  if (!changes.pool?.players.length) return <Screen><Empty icon={UsersRound} title="No players are put up yet" action="Add players" onAction={() => go(partPath(now.id, "players"))} /></Screen>;
  return <Choose now={now} changes={changes} category={category} />;
}

/** How high an iPhone's keyboard stands: a list makes room for it by itself there, what lies over the list does not. */
function useIphoneKeyboard(): number {
  const [high, setHigh] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const heard = [Keyboard.addListener("keyboardWillShow", (e) => setHigh(e.endCoordinates.height)), Keyboard.addListener("keyboardWillHide", () => setHigh(0))];
    return () => heard.forEach((h) => h.remove());
  }, []);
  return high;
}

/** The list's rows: a group's name, and those in it. */
type Line = { head: Group } | { player: Choice; free: boolean; first: boolean; last: boolean };

function Choose({ now, changes: { auction: { rules }, pool, busy, movePlayers }, category }: { now: LiveAuction; changes: ReturnType<typeof useChanges>; category: AuctionCategory }) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const list = useRef<FlatList<Line>>(null);
  const { room } = useKeyboardRoom(list);
  const keyboard = useIphoneKeyboard() || room;
  const [typed, setTyped] = useState("");
  const [ticks, setTicks] = useState<ReadonlySet<string>>(new Set());
  const [saved, setSaved] = useState(false);
  const [high, setHigh] = useState(0);
  useBackOnce(saved);
  const { sum, live } = now;
  const players = useMemo(() => byName(pool?.players ?? [], (p) => p.name), [pool]);
  const stuck = useMemo(() => stuckOf({ sum, live }), [sum, live]);
  const groups = useMemo(() => choices(rules, players, category.id, stuck, typed), [rules, players, category.id, stuck, typed]);
  const lines = useMemo(() => groups.flatMap((g): Line[] => [{ head: g }, ...g.players.map((player, i) => ({ player, free: g.free, first: i === 0, last: i === g.players.length - 1 }))]), [groups]);
  const free = players.filter((p) => p.category_id !== category.id && !stuck.has(p.id));
  // Who was bought meanwhile is not among them any more.
  const ticked = free.filter((p) => ticks.has(p.id));
  const ends = live?.last && ticked.some((p) => p.id === live.last?.player_id) ? undoEnds(live) : null;
  const tick = (id: string) => {
    setTicks((t) => new Set(t.has(id) ? [...t].filter((x) => x !== id) : [...t, id]));
    // On to the next name.
    setTyped("");
  };
  const tickAll = (ids: string[], on: boolean) => setTicks((t) => new Set(on ? [...t, ...ids] : [...t].filter((x) => !ids.includes(x))));
  const put = () => void movePlayers(ticked.map((p) => p.id), category.id, {
    done: ({ skipped }) => {
      if (skipped.length > 0) toast.error(leftSaid(skipped));
      // Not only who was moved just now: where an answer got lost, they are in it since the tap before.
      const into = ticked.length - skipped.length;
      if (into === 0) return;
      toast.success(`${playersText(into)} ${into === 1 ? "is" : "are"} in ${category.name}`);
      setSaved(true);
    },
  });
  const says = busy !== null ? "Putting them in" : ticked.length > 0 ? putSaid(ticked.length, category.name) : free.length > 0 ? `Tick who goes in ${category.name}` : "Everybody who can move is in it";
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* It stays in reach: ten names are typed one after the other. */}
      {players.length > 8 || typed ? <View style={{ width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 16, paddingVertical: 8 }}><SearchField value={typed} onChange={setTyped} placeholder="Find a player" /></View> : null}
      <FlatList
        ref={list}
        data={lines}
        keyExtractor={(line) => ("head" in line ? line.head.title : line.player.id)}
        initialNumToRender={14}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={ON_DRAG}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: room + high + 24, width: "100%", maxWidth: 720, alignSelf: "center" }}
        renderItem={({ item: line }) => {
          if ("head" in line) {
            const { title, free, players: of } = line.head;
            const all = of.every((p) => ticks.has(p.id));
            return <View style={{ paddingTop: 12, paddingBottom: 8 }}><SectionTitle title={title} action={free ? (all ? "Tick none" : "Tick all") : undefined} onAction={() => tickAll(of.map((p) => p.id), !all)} /></View>;
          }
          const { player, free, first, last } = line;
          return <Tick {...player} on={free ? ticks.has(player.id) : null} first={first} last={last} onTick={tick} />;
        }}
        ListEmptyComponent={<T c="muted" center style={{ padding: 20 }}>Nobody of this name is put up</T>}
      />
      {/* Over the list, and above the keyboard: the next name is typed while some are ticked. */}
      <View onLayout={(e) => setHigh(e.nativeEvent.layout.height)} style={{ position: "absolute", left: 0, right: 0, bottom: Math.max(0, keyboard - Math.max(0, inset.bottom - 10)) }}>
        <Dock>
          {ticked.length > 0 ? <T testID="ticked" v="small" c="muted" numberOfLines={2}>{ticked.map((p) => p.name).join(", ")}</T> : null}
          {ends ? <T v="small" c="muted">{ends}</T> : null}
          <Button testID="put-ticked" wide label={says} busy={busy !== null} disabled={ticked.length === 0} onPress={put} />
        </Dock>
      </View>
      <LeaveGuard changed={ticked.length > 0 && !saved} />
    </View>
  );
}

interface TickOf extends Choice {
  /** Null: they stay where they are. */
  on: boolean | null;
  first: boolean;
  last: boolean;
  onTick: (id: string) => void;
}

/** By itself: a tick must not draw 400 rows again. */
const Tick = memo(function Tick({ id, name, url, note, on, first, last, onTick }: TickOf) {
  const colors = useColors();
  return (
    <Lined first={first} last={last}>
      <Row
        testID={`tick-${name}`} title={name} note={note} lead={<Avatar name={name} url={url} size={36} />} chosen={on ?? undefined} onPress={on === null ? undefined : () => onTick(id)}
        end={on === null ? undefined : (
          <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: on ? 0 : 2, borderColor: colors.input, backgroundColor: on ? colors.primary : undefined }}>
            {on ? <Check size={16} color={colors.onPrimary} /> : null}
          </View>
        )}
      />
    </Lined>
  );
});
