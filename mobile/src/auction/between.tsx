import { Dices, Flag, Play } from "lucide-react-native";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { FlatList, Keyboard, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { play } from "@/bridge/haptics";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card, Divider } from "@/ui/card";
import { Choices } from "@/ui/choices";
import { SearchField } from "@/ui/field";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { Row } from "@/ui/list";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import type { LiveDoc } from "~/lib/auction/types";
import { ToTournament } from "./entry";
import { Said } from "./pad";
import { comersOf, drawOf, type Comer, type Message } from "./run-words";
import type { PadAction, Taps } from "./taps";
import type { LiveAuction } from "./use-live-auction";
import { lastSaid } from "./words";

interface BetweenOf {
  now: LiveAuction;
  live: LiveDoc;
  taps: Taps;
  message: Message | null;
  /** Sends the last sale to their group. */
  share: ReactNode;
  /** The group chosen on this phone. */
  from: string | null;
  onFrom: (id: string) => void;
  /** Asks before it ends. */
  onFinish: () => void;
}

/**
 * Between two players: what became of the last one, and the next. One is
 * drawn, or found by the name on the paper somebody pulled out of a bowl.
 */
export function Between({ now, live, taps, message, share, from, onFrom, onFinish }: BetweenOf) {
  const { auction: { rules }, sum, busy, line } = now;
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const list = useRef<FlatList<Comer>>(null);
  const { room } = useKeyboardRoom(list);
  const [typed, setTyped] = useState("");
  // Until somebody chooses, it goes on with the group the last one was drawn from.
  const wanted = from ?? live.draw_from;
  const next = useMemo(() => drawOf(rules, sum, wanted), [rules, sum, wanted]);
  const paused = live.status === "paused";
  const draw = paused || "over" in next ? null : next;
  const comers = useMemo(() => (draw ? comersOf(rules, sum, draw.group, typed) : []), [rules, sum, draw, typed]);

  const waits = taps.ends !== null || busy !== null || line === "none";
  /** Whom a tap in the list is bringing up. */
  const last = taps.taps[taps.taps.length - 1]?.action;
  const called = taps.ends === "next" && last?.type === "next" ? (last.player_id ?? null) : null;
  const tap = (action: PadAction) => {
    if (line !== "none" && taps.tap(action)) return true;
    play("refused");
    return false;
  };
  const undo = () => {
    if (tap({ type: "undo" })) play("undo");
  };
  const drawFrom = (id: string) => {
    if (tap({ type: "next", from: id })) onFrom(id);
  };
  const bring = (id: string) => {
    if (tap({ type: "next", player_id: id })) Keyboard.dismiss();
  };

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ref={list}
        data={comers}
        keyExtractor={(c) => c.player.id}
        initialNumToRender={12}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={ON_DRAG}
        contentContainerStyle={{ padding: 16, paddingBottom: Math.max(inset.bottom, room) + 96, width: "100%", maxWidth: 720, alignSelf: "center" }}
        ListHeaderComponent={
          <View style={{ gap: 14, paddingBottom: comers.length ? 12 : 0 }}>
            {live.last ? (
              // The keys beside it, or below where that leaves too little for a long name.
              <Card style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, padding: 14 }}>
                <T testID="last" v="strong" figures accessibilityLiveRegion="polite" style={{ flex: 1, minWidth: 180 }}>{lastSaid(live.last, now.auction.teams, rules)}</T>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                  {live.undo !== null ? <Button testID="undo" size="sm" look="outline" label={taps.ends === "undo" ? "Sending" : "Undo"} disabled={waits} onPress={undo} accessibilityHint={`Brings ${live.last.name} back`} /> : null}
                  {share}
                </View>
              </Card>
            ) : null}
            {paused ? (
              <>
                <T v="heading">Paused</T>
                <Button testID="go-on" wide icon={Play} label="Go on" busy={busy === "resume"} disabled={waits} onPress={() => void now.send({ type: "resume" })} style={LARGE} />
              </>
            ) : "over" in next ? (
              <>
                <T v="heading">{next.over}</T>
                <Button testID="finish" wide icon={Flag} label="Finish the auction" disabled={waits} onPress={onFinish} style={LARGE} />
              </>
            ) : (
              <>
                <Button
                  testID="draw" wide icon={Dices} label={taps.ends === "next" && called === null ? "Drawing" : next.says} busy={taps.ends === "next" && called === null} disabled={waits}
                  onPress={() => drawFrom(next.group.id)} style={LARGE}
                />
                {next.note ? <T v="small" c="muted" figures>{next.note}</T> : null}
                {next.groups.length > 1 ? <Choices label="Draw from" items={next.groups.map((g) => [g.id, `${g.label} ${g.count}`] as const)} value={next.group.id} onChange={(id) => id && onFrom(id)} /> : null}
                <SearchField value={typed} onChange={setTyped} placeholder="Or bring one up by name" />
              </>
            )}
          </View>
        }
        renderItem={({ item: { player, note }, index }) => (
          // One card from end to end.
          <View style={{ overflow: "hidden", backgroundColor: colors.card, ...corners(index === 0, index === comers.length - 1) }}>
            {index ? <Divider inset={16} /> : null}
            <Row
              testID={`next-${player.name}`} title={player.name} note={note} lead={<Avatar name={player.name} url={player.avatar_url} size={36} />} chosen={called === player.id}
              end={called === player.id ? <T v="label" c="muted">Sending</T> : undefined} onPress={() => bring(player.id)}
            />
          </View>
        )}
        ListEmptyComponent={draw && typed.trim() ? <T c="muted" center style={{ padding: 20 }}>Nobody of this name is still to come</T> : undefined}
        ListFooterComponent={<View style={{ paddingTop: 20 }}><ToTournament now={now} /></View>}
      />
      {/* Over the list, so that nothing in it moves under the finger. */}
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: Math.max(inset.bottom, room) + 12, paddingHorizontal: 16, alignItems: "center" }}>
        {message ? <Card style={{ width: "100%", maxWidth: 688, padding: 14 }}><Said message={message} /></Card> : null}
      </View>
    </View>
  );
}

/** Found without looking for it. */
const LARGE = { minHeight: 64 } as const;

const corners = (first: boolean, last: boolean) => ({
  borderTopLeftRadius: first ? radius.lg : 0, borderTopRightRadius: first ? radius.lg : 0, borderBottomLeftRadius: last ? radius.lg : 0, borderBottomRightRadius: last ? radius.lg : 0,
});
