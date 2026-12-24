import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, UserPlus, UsersRound } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "@/bridge/toast";
import { SLOW } from "@/data/list-query";
import { read } from "@/data/pages";
import { tournamentKey, type TournamentPage } from "@/data/tournament";
import { Button } from "@/ui/button";
import { Dock } from "@/ui/dock";
import { SearchField } from "@/ui/field";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { List, Row } from "@/ui/list";
import { usePull } from "@/ui/screen";
import { Empty } from "@/ui/states";
import { Swipe } from "@/ui/swipe";
import { Tabs } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { refreshAuctionFigures } from "~/app/tournaments/auction-actions";
import type { PoolPlayer } from "~/lib/auction/types";
import { createClient } from "~/lib/firebase/client";
import { useAsked } from "../../links/use-asked";
import { FEW, type PlayerLine } from "../board-words";
import { entryKey, ToTournament, toRun } from "../entry";
import { PlayerRow } from "../pool";
import type { LiveAuction } from "../use-live-auction";
import { useSendPlayers, type Club } from "./add-parts";
import { PlayerEdit } from "./player-edit";
import { AddSheet } from "./players-add";
import { groupsOf, headSaid, playersOf, playersSaid, shownOf } from "./players-words";

/** The head is one of them: a list keeps its place by the first in sight, so nothing moves for who types there or reads below. */
type Item = { key: "head" } | { key: string; line: PlayerLine; first: boolean; last: boolean } | { key: "nobody"; nobody: string };

const noStar = () => undefined;

/** Everybody in the auction, and the ways to put somebody in or to change one of them. */
export function Players({ now }: { now: LiveAuction }) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const { auction, pool, sum, status, refresh } = now;
  const { send, busy } = useSendPlayers(now.id);
  const club = useClub(now.id);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState("");
  const [adds, setAdds] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  useAsked("add", () => setAdds(true));
  const list = useRef<FlatList<Item>>(null);
  const { room } = useKeyboardRoom(list);
  // From its top, however far down the one before was read.
  useEffect(() => list.current?.scrollToOffset({ offset: 0, animated: false }), [chosen]);

  // Not `now`, which is another one with each bid.
  const of = { auction, pool, sum, status };
  const over = status === "finished";
  const lines = playersOf(of);
  const groups = groupsOf(of);
  // One that nobody is in any more is no longer among them.
  const group = groups.find((g) => g.value === chosen) ?? groups[0];
  const shown = shownOf(lines, group, query);
  const items: Item[] = [
    { key: "head" },
    ...shown.map((line, i) => ({ key: line.player.id, line, first: i === 0, last: i === shown.length - 1 })),
    ...(lines.length > 0 && shown.length === 0 ? [{ key: "nobody" as const, nobody: `Nobody here for "${query.trim()}"` }] : []),
  ];

  const head = headSaid(of);
  const row = ({ item }: { item: Item }) => {
    if ("line" in item) return <PlayerRow {...item.line} first={item.first} last={item.last} starred={null} onOpen={(player: PoolPlayer) => setOpenId(player.id)} onStar={noStar} />;
    if ("nobody" in item) return <T c="muted" center style={{ paddingVertical: 20 }}>{item.nobody}</T>;
    return (
      <View style={{ gap: 12, paddingBottom: 12 }}>
        {lines.length === 0 ? <Empty icon={UsersRound} title="No players yet" note="Put in everybody a team can buy: your club, a squad, or a list of names from a chat." />
          : <T c={head.short ? "warning" : "muted"} figures>{head.said}</T>}
        {/* Not taken from who has typed something as one of nine is taken out. */}
        {lines.length > FEW || query ? <SearchField value={query} onChange={setQuery} placeholder="Find a player" /> : null}
      </View>
    );
  };
  const readAgain = () => void send("figures", () => refreshAuctionFigures(now.id), ({ data }) => void toast.success(`${playersSaid(data!.updated)} up to date`), true);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Not in the list: a finger along them slides them, along the list it opens the next one. */}
      {group ? <View style={{ paddingVertical: 6 }}><Tabs items={groups} value={group.value} onChange={setChosen} /></View> : null}
      <Swipe items={groups} value={group?.value ?? ""} onChange={setChosen} style={{ flex: 1, minHeight: 0 }}>
        <FlatList
          ref={list}
          testID="auction-players"
          data={items}
          keyExtractor={(item) => item.key}
          renderItem={row}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          windowSize={9}
          initialNumToRender={12}
          ListFooterComponent={
            <View style={{ gap: 14, paddingTop: 6 }}>
              {over || lines.length === 0 ? null : (
                <List>
                  <Row
                    testID="figures" icon={RefreshCw} title="Read their figures again" note="It happens by itself when the auction starts, and when a player comes up." noteLines={0}
                    end={busy === "figures" ? <ActivityIndicator color={colors.brand} /> : <View />} disabled={busy !== null} onPress={readAgain}
                  />
                </List>
              )}
              <ToTournament now={now} />
            </View>
          }
          refreshControl={usePull(async () => refresh())}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={ON_DRAG}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingTop: group ? 4 : 16, paddingBottom: Math.max(over ? inset.bottom : 0, room) + 24, width: "100%", maxWidth: 720, alignSelf: "center" }}
        />
      </Swipe>
      {over ? null : (
        <Dock>
          {status === "setup" && lines.length > 0 ? (
            // Beside each other, or one over the other where the words are large.
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button testID="add-players" wide look="outline" label="Add players" onPress={() => setAdds(true)} style={{ flexGrow: 1 }} />
              <Button testID="players-done" wide label="Done" onPress={() => toRun(now.id)} style={{ flexGrow: 1 }} />
            </View>
          ) : <Button testID="add-players" wide icon={UserPlus} label="Add players" onPress={() => setAdds(true)} />}
        </Dock>
      )}
      <AddSheet now={now} club={club} open={adds} onClose={() => setAdds(false)} />
      <PlayerEdit now={now} club={club} id={openId} onClose={(id) => setOpenId((is) => (is === id ? null : is))} />
    </View>
  );
}

/** Whose tournament it is. Its page, where most come from, has read it already. */
function useClub(id: string): Club | null | undefined {
  const queries = useQueryClient();
  return useQuery({
    queryKey: [...entryKey(id), "club"],
    queryFn: async () => (await read<{ club: Club | null }>(createClient().from("tournaments").select("club:clubs(id, name)").eq("id", id).maybeSingle()))?.club ?? null,
    initialData: () => queries.getQueryData<TournamentPage | null>(tournamentKey(id))?.tournament.club,
    ...SLOW,
  }).data;
}
