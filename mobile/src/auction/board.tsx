import { router, useLocalSearchParams } from "expo-router";
import { Gavel } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { useViewerQuery } from "@/data/tournament";
import { useOtherAccount } from "@/data/use-other-account";
import { Invited } from "@/invite/invited";
import { Swell } from "@/scoring/board-motion";
import { useSend } from "@/tournaments/send";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Chip } from "@/ui/chip";
import { go } from "@/ui/go";
import { ON_DRAG, useKeyboardRoom } from "@/ui/keyboard-room";
import { List, Row, SectionTitle } from "@/ui/list";
import { usePull } from "@/ui/screen";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { copyAuctionSquads } from "~/app/tournaments/auction-actions";
import { useShortlist } from "~/components/auction/use-shortlist";
import { ruleLines } from "~/lib/auction/summary";
import type { LiveLot, PoolPlayer } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { invitedEmail } from "~/lib/invited";
import { useReadOut, useScale } from "./bar-parts";
import { BidBar, BidFoot } from "./bid-bar";
import { spoken, standsOf } from "./bid-words";
import { comingSaid, endedSaid, fillOf, foldsAtFirst, itemsOf, linesOf, partsOf, placeOf, recentOf, stateOf, stillOpen, yoursSaid, type Fold, type Item, type Open, type Part } from "./board-words";
import { Clock, useTimeUp } from "./clock";
import { ToTournament } from "./entry";
import { PlayerSheet } from "./player-sheet";
import { PlayerUp } from "./player-up";
import { FoldHead, PlayerRow } from "./pool";
import { ResultFiles } from "./result-files";
import { useShareSale } from "./sale-picture";
import { copiedSaid } from "./sheet-words";
import { Squads } from "./squads";
import { useBids } from "./use-bids";
import { useOrganiser, type LiveAuction } from "./use-live-auction";
import { amountOf, countsOf, priceOf } from "./words";

const NOBODY: ReadonlySet<string> = new Set();

/** The auction as everybody follows it, and at its bottom an owner's Bid. */
export function Board({ now }: { now: LiveAuction }) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const { status, live, mine, refresh } = now;
  const lot = live?.lot ?? null;
  const organiser = useOrganiser(now.id);
  const { data: viewer } = useViewerQuery(now.id);
  const shortlist = useShortlist(now.id);
  const wishes = mine.length > 0 && status !== "finished";
  const wanted = wishes ? shortlist.players : NOBODY;
  const bids = useBids(now, { list: wanted, up: useTimeUp(now), play });
  const share = useShareSale(now);

  const [folds, setFolds] = useState(() => foldsAtFirst(status));
  const [query, setQuery] = useState("");
  const lines = linesOf(now, wanted);
  const items = itemsOf(partsOf(now, organiser, lines.list.length, fillOf(now, viewer) !== null), lines, status, folds, query);

  const [asked, setAsked] = useState<Open | null>(null);
  const open = stillOpen(asked, lot);
  if (open !== asked) setAsked(open);
  const show = (player: PoolPlayer | null) => player && setAsked({ player, up: null, shown: true });
  const place = open && placeOf(open.player, now);
  // One that goes down after the sale stays as it was.
  const free = open && (open.up !== null || !place?.gone);

  const list = useRef<FlatList<Item>>(null);
  const { room } = useKeyboardRoom(list);
  const typing = useRef(false);
  const search = items.findIndex((item) => item.key === "to_come");
  // On Android the keyboard lies over the page: the field goes to its top, with whom it finds below.
  useEffect(() => {
    if (!room || !typing.current || search < 0) return;
    // A frame later the page has its new room to scroll in.
    const frame = requestAnimationFrame(() => list.current?.scrollToIndex({ index: search }));
    return () => cancelAnimationFrame(frame);
  }, [room, search]);

  const row = ({ item }: { item: Item }) => {
    if ("line" in item) {
      return <PlayerRow {...item.line} first={item.first} last={item.last} starred={wishes ? wanted.has(item.line.player.id) : null} onOpen={show} onStar={shortlist.toggle} />;
    }
    if ("nobody" in item) return <T c="muted" center style={{ paddingVertical: 20 }}>{item.nobody}</T>;
    if ("fold" in item) {
      return (
        <FoldHead
          fold={item.fold} title={item.title} count={item.count} open={item.open} onToggle={() => setFolds({ ...folds, [item.fold]: !item.open })}
          search={item.search ? { query, onQuery: setQuery, onTyping: (on) => { typing.current = on; } } : null}
        />
      );
    }
    return <View style={{ gap: 10, paddingBottom: 12 }}><Shown part={item.part} now={now} list={wanted} share={share.button} onPlayer={show} /></View>;
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        ref={list}
        testID="auction-board"
        data={items}
        keyExtractor={(item) => item.key}
        renderItem={row}
        // What changes above the first row in sight moves nothing for who reads below it.
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        onScrollToIndexFailed={() => undefined}
        windowSize={9}
        refreshControl={usePull(async () => refresh())}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={ON_DRAG}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingTop: 12, paddingBottom: Math.max(bids ? 0 : inset.bottom, room) + 24, width: "100%", maxWidth: 720, alignSelf: "center" }}
      />
      {bids ? <BidBar now={now} bids={bids} /> : null}
      <PlayerSheet
        player={open?.player ?? null} rules={now.auction.rules} open={open?.shown === true} onClose={() => setAsked(open && { ...open, shown: false })} note={place?.said}
        star={wishes && open && free ? { on: wanted.has(open.player.id), toggle: () => shortlist.toggle(open.player.id) } : null}
        footer={bids ? <BidFoot now={now} bids={bids} /> : undefined}
      />
      {share.sheet}
    </View>
  );
}

interface ShownOf {
  part: Exclude<Part, Fold>;
  now: LiveAuction;
  /** Whom an owner wants. */
  list: ReadonlySet<string>;
  /** Sends the last sale to their group. */
  share: ReactNode;
  onPlayer: (player: PoolPlayer | null) => void;
}

function Shown({ part, now, list, share, onPlayer }: ShownOf) {
  const scale = useScale();
  const { auction: { rules }, live, sum, status, mine } = now;
  switch (part) {
    case "state": return (
      // Room for two lines, as "Reconnecting" comes and goes.
      <View style={{ minHeight: 40 * scale, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View accessible accessibilityLiveRegion="polite"><Chip {...stateOf(status, now.line)} /></View>
        <T v="small" c="muted" figures style={{ flex: 1 }}>{countsOf(sum, status)}</T>
      </View>
    );
    case "soon": return (
      <Card style={{ padding: 16, gap: 2 }}>
        <T v="heading">The auction has not started</T>
        <T c="muted">This page changes by itself.</T>
      </Card>
    );
    case "yours": return <Yours now={now} />;
    case "run": return <ToRun now={now} />;
    case "sign_in": return <AskOwner />;
    case "up": return <Up now={now} list={list} share={share} onPlayer={onPlayer} />;
    case "fill": return <Fill now={now} />;
    case "squads": return (
      <>
        <ResultFiles now={now} />
        <SectionTitle title="Teams" />
        <Squads sum={sum} rules={rules} first={mine} holder={live?.lot?.team_id} status={status} onPlayer={(p) => onPlayer(p.player)} />
      </>
    );
    case "buys": return (
      <>
        <SectionTitle title="Top buys" />
        <List>
          {sum.top_buys.map((buy) => (
            <Row
              key={buy.id} title={buy.name} note={buy.team.name} lead={<Avatar name={buy.name} url={buy.player?.avatar_url} size={36} />}
              end={<T v="label" figures>{priceOf(buy, rules)}</T>} onPress={() => onPlayer(buy.player)}
            />
          ))}
        </List>
      </>
    );
    case "rules": return (
      <>
        <SectionTitle title="The rules" />
        <Card style={{ padding: 16, gap: 8 }}>{ruleLines(rules).map((line) => <T key={line} v="small">{line}</T>)}</Card>
      </>
    );
    case "tournament": return <ToTournament now={now} />;
  }
}

/** Before the start, for an owner. */
function Yours({ now: { auction, mine } }: { now: LiveAuction }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: radius.lg, backgroundColor: colors.soft }}>
      {auction.teams.filter((team) => mine.includes(team.id)).slice(0, 1).map((team) => <Crest key={team.id} name={team.name} short={team.short_name} url={team.logo_url} size={44} />)}
      <View style={{ flex: 1, gap: 2 }}>
        <T v="heading" c="onSoft">{yoursSaid(auction, mine)}</T>
        <T v="small">Keep this page open. With the phone locked you feel nothing.</T>
      </View>
    </View>
  );
}

/** In the place of this page, as from there to here: with both open, both would listen. Before the start that is all there is to do here. */
function ToRun({ now: { id, status } }: { now: LiveAuction }) {
  const label = status === "setup" ? "Get the auction ready" : status === "finished" ? "The auctioneer's page" : "Run the auction";
  return <Button testID="run" wide look={status === "setup" ? "primary" : "outline"} icon={Gavel} label={label} onPress={() => router.replace(`/tournaments/${id}/auction/run`)} />;
}

/** An owner on the wrong account learns which one this is, and from their invitation which one it has to be. */
function AskOwner() {
  const { user } = useAuth();
  const { change, busy } = useOtherAccount();
  const invited = invitedEmail(useLocalSearchParams<{ invite?: string }>().invite);
  if (invited && invited !== user?.email) return <Invited to="auction" needed />;
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <T>{user ? `Team owner? The organiser has not named ${user.email ?? "this account"}.` : "Team owners: sign in to bid for your team."}</T>
      <Button testID="owner-sign-in" look="outline" label={user ? "Use another account" : "Sign in"} busy={busy} onPress={() => (user ? void change() : go("/sign-in"))} />
    </Card>
  );
}

/** After the end, for who runs a team and not the auction. */
function Fill({ now }: { now: LiveAuction }) {
  const { busy, send } = useSend(`${now.id} fill`);
  const { data: viewer } = useViewerQuery(now.id);
  const fill = fillOf(now, viewer);
  /** Whom it left out, once it is done. */
  const [left, setLeft] = useState<string[] | null>(null);
  const copied = ({ data }: Awaited<ReturnType<typeof copyAuctionSquads>>, there: boolean) => {
    const said = copiedSaid(data!);
    if (said.done) toast.success(said.done);
    setLeft(said.left);
    if (!there && said.left.length > 0) toast.error(said.left.join(" "));
  };
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <T>{left ? "They are in. Do it again after a trade." : fill?.text}</T>
      {left?.map((l) => <T key={l} c="danger" accessibilityLiveRegion="polite">{l}</T>)}
      {fill?.key ? <Button testID="fill" wide look="outline" label={busy === null ? fill.key : "Putting them in"} busy={busy !== null} onPress={() => void send("squads", () => copyAuctionSquads(now.id), copied)} /> : null}
    </Card>
  );
}

/**
 * Who is up and how it stands, or what became of the last one. As tall as it
 * ever was: players come and go, and nothing below moves under a finger.
 */
function Up({ now, list, share, onPlayer }: Omit<ShownOf, "part">) {
  const [tall, setTall] = useState(0);
  const { auction, live, sum, mine } = now;
  const lot = live?.lot ?? null;
  // To an owner the bar says it.
  const alone = mine.length === 0;
  const stands = lot ? spoken(standsOf(lot, { ...auction, mine }).says) : endedSaid(now);
  useReadOut(alone ? stands : null);
  return (
    <View onLayout={(e) => setTall(e.nativeEvent.layout.height)} style={{ minHeight: tall, gap: 10 }}>
      {lot ? (
        <>
          {list.has(lot.player_id) ? <Chip tone="good" label="On your list" /> : null}
          <PlayerUp lot={lot} player={sum.on_block} auction={auction} onPress={() => onPlayer(sum.on_block)} />
          <Card style={{ padding: 16, gap: 8 }}>
            {alone ? <Price now={now} lot={lot} stands={stands} /> : null}
            <Recent lot={lot} now={now} />
          </Card>
        </>
      ) : (
        <>
          <Ended now={now} said={stands} next={comingSaid(now, list)} onPlayer={onPlayer} />
          {share}
        </>
      )}
    </View>
  );
}

/** For who has no bar: the price, whose it is and the seconds. As high with a bid as without. */
function Price({ now, lot, stands }: { now: LiveAuction; lot: LiveLot; stands: string }) {
  const scale = useScale();
  const { auction, line } = now;
  const holder = auction.teams.find((team) => team.id === lot.team_id);
  const price = amountOf(lot.amount ?? lot.base, auction.rules);
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
        <View accessible accessibilityLiveRegion="polite" accessibilityLabel={stands} style={{ flex: 1 }}>
          <T v="small" c="muted">{lot.amount === null ? "Opens at" : "The bid"}</T>
          <Swell on={price}>
            <T testID="price" v="title" c={line === "good" ? "foreground" : "muted"} figures numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 36, lineHeight: 42 }}>{price}</T>
          </Swell>
        </View>
        <Clock now={now} />
      </View>
      <View style={{ height: 46 * scale, flexDirection: "row", alignItems: "center", gap: 10 }}>
        {holder ? <Crest name={holder.name} short={holder.short_name} url={holder.logo_url} size={32} /> : null}
        <T v={holder ? "strong" : "body"} c={holder ? "foreground" : "muted"} numberOfLines={2} style={{ flex: 1 }}>{holder?.name ?? (lot.amount === null ? "No bid yet" : "Another team")}</T>
      </View>
    </>
  );
}

/** How the price got where it is. */
function Recent({ now: { auction, mine }, lot }: { now: LiveAuction; lot: LiveLot }) {
  const scale = useScale();
  const recent = recentOf(lot, auction);
  return (
    <View style={{ height: 40 * scale, justifyContent: "center" }}>
      <T testID="recent" v="small" c="muted" figures numberOfLines={2} adjustsFontSizeToFit accessibilityLabel={recent?.spoken}>{recent?.text ?? (mine.length > 0 ? "No bid yet" : "")}</T>
    </View>
  );
}

/** Nobody is up: what became of the last one, and who comes next. */
function Ended({ now, said, next, onPlayer }: Pick<ShownOf, "now" | "onPlayer"> & { said: string; next: string }) {
  const last = now.live?.last;
  const player = now.pool?.players.find((p) => p.id === last?.player_id) ?? null;
  return (
    <Card onPress={player ? () => onPlayer(player) : undefined} label={`${said}. ${next}`} style={{ flexGrow: 1, padding: 16, gap: 10, alignItems: "center", justifyContent: "center" }}>
      {last ? <Avatar name={last.name} url={player?.avatar_url} size={76} /> : null}
      <T testID="ended" v="heading" center accessibilityLiveRegion="polite">{said}</T>
      <T v="small" c="muted" center>{next}</T>
    </Card>
  );
}
