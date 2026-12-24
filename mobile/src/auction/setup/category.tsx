import { router } from "expo-router";
import { Layers, Pencil, Trash2, UserPlus, X } from "lucide-react-native";
import { memo, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { toast } from "@/bridge/toast";
import { Avatar } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Dock } from "@/ui/dock";
import { SearchField } from "@/ui/field";
import { go, useBackOnce } from "@/ui/go";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { List, Row, SectionTitle } from "@/ui/list";
import { tappedTwice } from "@/ui/pull-down";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { categoryOf } from "~/lib/auction/summary";
import type { AuctionCategory, PoolPlayer } from "~/lib/auction/types";
import { byName } from "~/lib/player-order";
import { textHas } from "~/lib/utils";
import { partPath } from "../links";
import { undoEnds } from "../sheet-words";
import type { LiveAuction } from "../use-live-auction";
import { categoryPath, categorySays, inItSaid, leftSaid, stuckOf, withoutSaid } from "./categories-words";
import { CategorySheet } from "./category-sheet";
import { useChanges } from "./changes";
import { Lined } from "./lined";
import { NotNow } from "./not-now";
import { tryOut, whyNotNow } from "./rules-words";

/** Somebody else deleted it while its page was open, or the one to choose its players on. */
export const NoCategory = ({ id }: { id: string }) => (
  <Screen><Empty icon={Layers} title="This category has been removed" action="See the categories" onAction={() => router.dismissTo(partPath(id, "categories"))} /></Screen>
);

/** One category: what it is, who is in it, and the way to put more in. */
export function Category({ now, category: id }: { now: LiveAuction; category: string }) {
  const changes = useChanges(now);
  const there = categoryOf(changes.auction.rules, id);
  /** As it was last. Deleted by this phone it is still shown, until the server's yes and on the way back. */
  const [last, setLast] = useState(there);
  if (there && there !== last) setLast(there);
  const [deleted, setDeleted] = useState(false);
  useBackOnce(deleted);
  const category = there ?? (deleted || changes.busy !== null ? last : null);
  if (!category) return <NoCategory id={now.id} />;
  return <There now={now} changes={changes} category={category} onDeleted={() => setDeleted(true)} />;
}

function There({ now, changes, category, onDeleted }: { now: LiveAuction; changes: ReturnType<typeof useChanges>; category: AuctionCategory; onDeleted: () => void }) {
  const { auction: { rules }, pool, busy, saveRules, movePlayers } = changes;
  const { id, name } = category;
  const colors = useColors();
  const list = useRef<FlatList<PoolPlayer>>(null);
  const { room } = useKeyboardRoom(list);
  const [typed, setTyped] = useState("");
  /** Each opening an object of its own: a late answer closes only the one it was sent from. */
  const [sheet, setSheet] = useState<{ of: "change" | "delete" } | null>(null);
  /** On their way out of it. */
  const [leaving, setLeaving] = useState<readonly string[]>([]);
  const why = whyNotNow(now, "categories");
  const over = now.status === "finished";
  const stuck = stuckOf(now);
  const last = undoEnds(now.live) && now.live?.last?.player_id;
  const all = useMemo(() => byName(pool?.players.filter((p) => p.category_id === id) ?? [], (p) => p.name), [pool, id]);
  const shown = all.filter((p) => textHas(p.name, typed.trim()));
  // Without it the lowest base price may be another, and more than a purse can fill a squad with.
  const wrong = why ? null : tryOut(rules, { without_category: id }).wrong;
  const close = () => setSheet(null);
  const move = (player: string, to: string | null, then?: () => void) => movePlayers([player], to, {
    waits: true,
    done: ({ skipped }) => {
      if (skipped.length > 0) toast.error(leftSaid(skipped));
      else then?.();
    },
  });
  const take = (player: string, who: string) => {
    if (tappedTwice(`out ${player}`)) return;
    setLeaving((l) => [...l, player]);
    // One of thirty small keys: a wrong one is undone as quickly.
    void move(player, null, () => toast.success(`${who} is out of ${name}`, { duration: 6000, action: { label: "Put back", onClick: () => void move(player, id) } }))
      ?.then(() => setLeaving((l) => l.filter((p) => p !== player)));
  };
  const remove = () => void saveRules({ without_category: id }, {
    done: () => {
      close();
      toast.success(`${name} is deleted`);
      onDeleted();
    },
  });
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        ref={list}
        data={shown}
        keyExtractor={(p) => p.id}
        initialNumToRender={12}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={ON_DRAG}
        contentContainerStyle={{ padding: 16, paddingBottom: room + 32, width: "100%", maxWidth: 720, alignSelf: "center" }}
        ListHeaderComponent={
          <View style={{ gap: 14, paddingBottom: 12 }}>
            <NotNow id={now.id} why={why} note={over ? null : "Its players can be moved all the same"} />
            <List><Row testID="category-rules" icon={Pencil} title={name} titleLines={0} note={categorySays(category, rules)} noteLines={0} onPress={why ? undefined : () => setSheet({ of: "change" })} /></List>
            {all.length > 0 ? <SectionTitle title="Players in it" /> : null}
            {/* With something typed it stays, however few are left: nothing else would bring the others back. */}
            {all.length > 8 || typed ? <SearchField value={typed} onChange={setTyped} placeholder="Find a player" /> : null}
          </View>
        }
        renderItem={({ item: p, index }) => (
          <InIt
            id={p.id} name={p.name} url={p.avatar_url} note={stuck.get(p.id) ?? inItSaid(rules, p, p.id === last)} from={over || stuck.has(p.id) ? null : name} leaving={leaving.includes(p.id)}
            first={index === 0} last={index === shown.length - 1} onTake={take}
          />
        )}
        ListEmptyComponent={<T c="muted" center style={{ padding: 20 }}>{all.length > 0 ? "Nobody of this name is in it" : "Nobody is in it yet"}</T>}
        ListFooterComponent={<View style={{ paddingTop: 20 }}><List><Row testID="delete-category" icon={Trash2} danger title="Delete this category" disabled={why !== null} onPress={() => setSheet({ of: "delete" })} /></List></View>}
      />
      {over ? null : <Dock><Button testID="put-players" wide icon={UserPlus} label="Put players in it" onPress={() => go(categoryPath(now.id, id, "category-players"))} /></Dock>}
      <CategorySheet now={now} rules={rules} category={category} open={sheet?.of === "change"} busy={busy !== null} onSave={(change) => void saveRules(change, { done: () => setSheet((s) => (s === sheet ? null : s)) })} onClose={close} />
      <Sheet open={sheet?.of === "delete"} onClose={close} title={`Delete ${name}?`}>
        <T c="muted">{withoutSaid(all.length, rules)}</T>
        {why || wrong ? <T v="small" c={why ? "muted" : "danger"} accessibilityLiveRegion="polite">{why ?? wrong?.message}</T> : null}
        <Button testID="delete-it" wide look="danger" label="Delete it" busy={busy !== null} disabled={why !== null || wrong !== null} onPress={remove} />
        <Button wide look="ghost" label="Keep it" onPress={close} />
      </Sheet>
    </View>
  );
}

interface InItOf {
  id: string;
  name: string;
  url: string | null;
  note: string;
  /** What they can be taken out of; null: they stay. */
  from: string | null;
  leaving: boolean;
  first: boolean;
  last: boolean;
  onTake: (id: string, name: string) => void;
}

/** By itself: with every bid the page is drawn again. */
const InIt = memo(function InIt({ id, name, url, note, from, leaving, first, last, onTake }: InItOf) {
  const colors = useColors();
  return (
    <Lined first={first} last={last}>
      <Row
        testID={`in-${name}`} title={name} note={note} noteLines={0} lead={<Avatar name={name} url={url} size={36} />}
        end={from === null ? undefined : leaving ? <View style={{ width: 44 }}><ActivityIndicator color={colors.brand} /></View> : <IconButton icon={X} label={`Take ${name} out of ${from}`} onPress={() => onTake(id, name)} />}
      />
    </Lined>
  );
});
