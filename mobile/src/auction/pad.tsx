import { Play, Undo2, type LucideIcon } from "lucide-react-native";
import { useRef, useState } from "react";
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { play } from "@/bridge/haptics";
import type { Feel } from "@/feel/patterns";
import { Swell } from "@/scoring/board-motion";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { radius, useColors, type Colors } from "@/ui/theme";
import { useAim } from "~/components/auction/use-aim";
import { AIM_MS } from "~/lib/auction/aim";
import type { AuctionRules, LiveDoc, LiveLot, PoolPlayer } from "~/lib/auction/types";
import { Amounts } from "./amounts";
import { NO_RIPPLE, useReadOut, useScale } from "./bar-parts";
import { Clock } from "./clock";
import { GAP, PAD_TEXT, padSizes, type PadSizes } from "./pad-sums";
import { PlayerUp } from "./player-up";
import { endKeys, soldNow, soldSaid, teamKeys, undoSaid, type EndKey, type KeySaid, type Message, type TeamKey } from "./run-words";
import type { Taps } from "./taps";
import type { LiveAuction } from "./use-live-auction";
import { amountOf, amountOnKey, upNote } from "./words";

interface PadOf {
  now: LiveAuction;
  live: LiveDoc;
  /** Who is up, with the taps on their way counted. */
  lot: LiveLot;
  taps: Taps;
  message: Message | null;
  /** Of the page it fills. */
  height: number;
  /** How far down the teams are, where they do not all fit: that stays from player to player. */
  down: number;
  onDown: (y: number) => void;
  onPlayer: (player: PoolPlayer | null) => void;
}

/**
 * The auctioneer's keys while a player is up. Whoever has it looks at the
 * hall, so everything has its place and its height, whatever is bid. A tap
 * shows at once, and grey until the server has it.
 */
export function Pad({ now, live, lot, taps, message, height, down, onDown, onPlayer }: PadOf) {
  const below = Math.max(useSafeAreaInsets().bottom, 10);
  const { rules, teams } = now.auction;
  const at = padSizes({ height: height - below, text: useScale(), teams: teams.length });
  const player = now.pool?.players.find((p) => p.id === lot.player_id) ?? null;
  const paused = live.status === "paused";
  const goes = !paused && !taps.ends && now.line !== "none";
  return (
    <View style={{ flex: 1, width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 12, paddingBottom: below }}>
      <View style={{ height: at.player, marginVertical: 6 }}>
        {at.full ? <PlayerUp small lot={lot} player={player} auction={now.auction} onPress={() => onPlayer(player)} />
          : <Named lot={lot} player={player} rules={rules} onPress={() => onPlayer(player)} />}
      </View>
      {/* On a tall phone with few teams there is room around the price. */}
      <View style={{ flexGrow: 1, justifyContent: "center" }}>
        <Stands now={now} live={live} lot={lot} at={at} grey={taps.taps.length > 0 || now.line !== "good"} />
      </View>
      {at.asks ? (
        <View style={{ height: at.asks, justifyContent: "flex-end" }}>
          {goes && taps.asks !== null ? <T v="label" figures numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={PAD_TEXT}>{`Who bids ${amountOf(taps.asks, rules)}?`}</T> : null}
        </View>
      ) : null}
      <View style={{ marginVertical: GAP }}>
        <Amounts rules={rules} lot={lot} value={taps.raised} onChange={taps.raise} disabled={!goes} own={taps.own} />
      </View>
      {paused ? (
        <View style={{ flexBasis: at.teams, flexShrink: 1, minHeight: 100, justifyContent: "center", gap: 10 }}>
          <T v="heading" center>Paused</T>
          <Button testID="go-on" wide icon={Play} label="Go on" busy={now.busy === "resume"} disabled={now.line === "none" || taps.taps.length > 0} onPress={() => void now.send({ type: "resume" })} />
        </View>
      ) : (
        <Teams at={at} keys={teamKeys(now.auction, live, taps, now.line)} lot={lot} taps={taps} rules={rules} down={down} onDown={onDown} />
      )}
      <View style={{ height: at.said, marginVertical: 4, justifyContent: "center" }}><Said message={message} /></View>
      <Ends now={now} lot={lot} taps={taps} height={at.ends} />
    </View>
  );
}

/**
 * Of all there is to say what matters most: two lines at most, and smaller
 * before it is cut. The lines are a little less than the room they have:
 * Android rounds them up and not the room, and such text would get tiny.
 */
export const Said = ({ message }: { message: Message | null }) => (
  <T testID="said" v="label" figures c={message?.tone ?? "muted"} numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={PAD_TEXT} accessibilityLiveRegion="polite" style={{ lineHeight: 18 }}>{message?.text ?? ""}</T>
);

/** Who is up in one line, where the room is needed for the keys. */
function Named({ lot, player, rules, onPress }: { lot: LiveLot; player: PoolPlayer | null; rules: AuctionRules; onPress: () => void }) {
  const note = upNote(lot, player, rules);
  return (
    <Press onPress={onPress} accessibilityLabel={[lot.name, note].filter(Boolean).join(". ")} accessibilityHint="Shows all figures" style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: radius.md }}>
      <Avatar name={lot.name} url={player?.avatar_url} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="strong" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={PAD_TEXT}>{lot.name}</T>
        {note ? <T v="small" c="muted" numberOfLines={1} maxFontSizeMultiplier={PAD_TEXT}>{note}</T> : null}
      </View>
    </Press>
  );
}

/** The price, whose it is, what a sale now would leave them, and the seconds. */
function Stands({ now, live, lot, at, grey }: { now: LiveAuction; live: LiveDoc; lot: LiveLot; at: PadSizes; grey: boolean }) {
  const { rules, teams } = now.auction;
  const holder = teams.find((t) => t.id === lot.team_id);
  const price = amountOf(lot.amount ?? lot.base, rules);
  const whose = holder?.name ?? "No bid yet";
  const face = at.full ? 48 : 40;
  const [clock, em] = at.full ? (["title", 28] as const) : (["heading", 19] as const);
  const digits = rules.timer_seconds === null ? 0 : String(rules.timer_seconds).length;
  const scale = useScale();
  const c = grey ? "muted" : "foreground";
  useReadOut(`${price}, ${whose}`);
  return (
    <View style={{ height: at.stands, flexDirection: "row", alignItems: "center", gap: 10 }}>
      {/* Its place is there before the first bid, under the player's photo. */}
      <View style={{ width: face }}>{holder ? <Crest name={holder.name} short={holder.short_name} url={holder.logo_url} size={face} /> : null}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ height: at.priceLine, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Swell on={price}>
              <T testID="price" v="title" c={c} figures numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} accessibilityLiveRegion="polite" accessibilityLabel={`${price}, ${whose}`} style={{ fontSize: at.price, lineHeight: at.priceLine - 1 }}>{price}</T>
            </Swell>
          </View>
          {/* As wide as its seconds ever are: the price beside it keeps its size as they go. */}
          {digits ? <View style={{ minWidth: (digits * 0.62 + 0.45) * em * scale, alignItems: "flex-end" }}><Clock now={now} v={clock} /></View> : null}
        </View>
        <T testID="holder" v="strong" c={c} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={PAD_TEXT}>{whose}</T>
        <T v="small" c="muted" figures numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={PAD_TEXT}>{soldNow(now.auction, live, lot) ?? ""}</T>
      </View>
    </View>
  );
}

interface TeamsOf extends Pick<PadOf, "lot" | "taps" | "down" | "onDown"> {
  at: PadSizes;
  keys: TeamKey[];
  rules: AuctionRules;
}

/** Two in a row, always in the same order. */
function Teams({ at, keys, lot, taps, rules, down, onDown }: TeamsOf) {
  const [start] = useState(down);
  const scrolled = (e: NativeSyntheticEvent<NativeScrollEvent>) => onDown(e.nativeEvent.contentOffset.y);
  const { asks, own, tap } = taps;
  return (
    <ScrollView
      style={{ flexGrow: 0, flexShrink: 1, flexBasis: at.teams }} contentContainerStyle={{ flexGrow: 1, gap: GAP }}
      contentOffset={{ x: 0, y: start }} onScrollEndDrag={scrolled} onMomentumScrollEnd={scrolled} alwaysBounceVertical={false} persistentScrollbar
    >
      {keys.flatMap((_, i) => (i % 2 ? [] : [keys.slice(i, i + 2)])).map((pair) => (
        <View key={pair[0]!.team.id} style={{ flexGrow: 1, flexBasis: at.low, maxHeight: at.high, flexDirection: "row", gap: GAP }}>
          {pair.map((of) => (
            <Team key={of.team.id} of={of} large={at.large} what={`${lot.seq}:${asks}`} own={own} bids={asks === null ? "" : amountOnKey(asks, rules)} onBid={() => asks !== null && tap({ type: "bid", team_id: of.team.id, amount: asks })} />
          ))}
          {pair.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </ScrollView>
  );
}

type Ink = keyof Colors | "muted";

const TEAM: Record<TeamKey["look"], (c: Colors) => { bg: string; edge: string; name: Ink; note: Ink }> = {
  go: (c) => ({ bg: c.card, edge: c.input, name: "foreground", note: "muted" }),
  holds: (c) => ({ bg: c.soft, edge: c.onSoft, name: "onSoft", note: "onSoft" }),
  // Seen at once among the others: it may be the wrong one.
  sending: (c) => ({ bg: c.muted, edge: c.foreground, name: "muted", note: "muted" }),
  off: (c) => ({ bg: c.muted, edge: c.muted, name: "muted", note: "muted" }),
};

/** As the site takes one: anything else is no colour. */
const colourOf = (colour: string | null) => (colour && /^#[0-9a-f]{6}$/i.test(colour) ? colour : undefined);

/**
 * A tap is this team's bid at what the page asked for when the finger came
 * down. Why a team cannot bid is there to read, so not `disabled`, which fades.
 * Android passes over a key that says it is off, and finds only what is really
 * there inside it: `collapsable={false}` where that fills the key, here and below.
 */
function Team({ of: { team, look, note }, large, what, own, bids, onBid }: { of: TeamKey; large: boolean; what: string; own: boolean; bids: string; onBid: () => boolean }) {
  const colors = useColors();
  const { onPressIn, mayGo, missed } = useAim(what, { own });
  const { bg, edge, name, note: ink } = TEAM[look](colors);
  const go = look === "go";
  const press = () => {
    // Asked once for each tap, as it takes the touch with it.
    const may = mayGo();
    // Tapped twice in the noise, it is one bid.
    if (look === "holds" || look === "sending") return;
    play(go && may === "go" && onBid() ? "one" : "refused");
  };
  return (
    <Press
      testID={`team-${team.name}`} shrink feel={null} onPressIn={onPressIn} onPress={press} pressRetentionOffset={14}
      accessibilityLabel={[team.name, go && `bids ${bids}`, note].filter(Boolean).join(", ")} accessibilityState={{ disabled: !go, selected: look === "holds", busy: look === "sending" }}
      style={{ flex: 1, flexDirection: "row", overflow: "hidden", borderRadius: radius.md, borderWidth: 1, borderColor: edge, backgroundColor: bg }}
      {...(go ? null : NO_RIPPLE)}
    >
      <View style={{ width: 5, backgroundColor: colourOf(team.primary_color) }} />
      <View collapsable={false} style={{ flex: 1, minWidth: 0, justifyContent: "center", paddingHorizontal: large ? 12 : 9 }}>
        <T v={large ? "strong" : "label"} c={name} numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={PAD_TEXT} style={{ lineHeight: large ? 20 : 16 }}>{team.name}</T>
        <T v={large ? "small" : "tiny"} c={missed && go ? "warning" : ink} figures numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={PAD_TEXT} style={{ lineHeight: large ? 17 : 14 }}>{missed && go ? `Tap again: ${bids}` : note}</T>
      </View>
    </Press>
  );
}

/** Undo, Unsold and Sold, each in its place in every state. */
function Ends({ now: { auction, line }, lot, taps, height }: { now: LiveAuction; lot: LiveLot; taps: Taps; height: number }) {
  const looks = endKeys(taps, line);
  // Whom it sells, to whom and for what: a bid that came just now is not sold unseen.
  const of = { what: `${lot.seq}:${lot.team_id}:${lot.amount}:${taps.ends}`, own: taps.own };
  return (
    <View style={{ height, flexDirection: "row", gap: GAP }}>
      <End {...of} id="undo" wide={3} icon={Undo2} look={looks.undo} said={undoSaid(auction, taps)} feel="undo" onTap={() => taps.tap({ type: "undo" })} />
      <End {...of} id="unsold" wide={2.2} look={looks.unsold} said={{ does: "Unsold", what: null, spoken: "Unsold" }} feel="dot" onTap={() => taps.tap({ type: "unsold" })} />
      <End {...of} id="sell" wide={4} main look={looks.sell} said={soldSaid(auction, lot)} feel="sold" onTap={() => taps.tap({ type: "sell" })} />
    </View>
  );
}

interface EndOf {
  id: EndKey;
  wide: number;
  icon?: LucideIcon;
  /** The one that is meant: Sold. */
  main?: boolean;
  look: "on" | "off" | "sending";
  said: KeySaid;
  what: string;
  own: boolean;
  feel: Feel;
  onTap: () => boolean;
}

function End({ id, wide, icon: Icon, main = false, look, said, what, own, feel, onTap }: EndOf) {
  const colors = useColors();
  const { onPressIn, mayGo, missed } = useAim(what, { own });
  const went = useRef(-Infinity);
  const on = look === "on";
  const c = !on ? "mutedText" : main ? "onPrimary" : "foreground";
  const below = look === "sending" ? "Sending" : missed && on ? "Tap again" : said.what;
  const press = () => {
    const may = mayGo();
    // Tapped twice in the noise, it is one: a second Undo would take back a bid that stands.
    if (look === "sending" || performance.now() - went.current < AIM_MS) return;
    const did = on && may === "go" && onTap();
    if (did) went.current = performance.now();
    play(did ? feel : "refused");
  };
  return (
    <Press
      testID={id} shrink feel={null} ink={colors[c]} onPressIn={onPressIn} onPress={press} pressRetentionOffset={14}
      accessibilityLabel={look === "sending" ? `${said.spoken}, sending` : said.spoken} accessibilityState={{ disabled: !on, busy: look === "sending" }}
      style={{
        flex: wide, borderRadius: radius.md, borderWidth: 1,
        backgroundColor: !on ? colors.muted : main ? colors.primary : colors.card, borderColor: !on ? colors.muted : main ? colors.primary : colors.input,
      }}
      {...(on ? null : NO_RIPPLE)}
    >
      <View collapsable={false} style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
        {/* Without a limit the row is as wide as its words, and they stick out of the key. */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, maxWidth: "100%" }}>
          {Icon ? <Icon size={14} color={colors[c]} /> : null}
          <T v="label" c={c} center numberOfLines={2} adjustsFontSizeToFit maxFontSizeMultiplier={PAD_TEXT} style={{ flexShrink: 1, lineHeight: 16 }}>{said.does}</T>
        </View>
        {below ? <T v="tiny" c={c} center figures numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={PAD_TEXT} style={{ lineHeight: 14 }}>{below}</T> : null}
      </View>
    </Press>
  );
}
