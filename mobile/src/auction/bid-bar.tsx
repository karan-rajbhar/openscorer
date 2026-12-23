import { Star } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { AccessibilityInfo, Keyboard, Platform, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Swell } from "@/scoring/board-motion";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { alpha, radius, useColors, type Colors } from "@/ui/theme";
import { Amounts } from "./amounts";
import { whole, type Bar, type Tone } from "./bid-words";
import { Clock } from "./clock";
import type { Bids } from "./use-bids";
import type { LiveAuction } from "./use-live-auction";

const spoken = ({ says }: Bar) => whole(says).replaceAll(" · ", ", ");

/** Android reads a line by itself when it changes; an iPhone has to be told. */
function useReadOut(text: string | null) {
  const last = useRef(text);
  useEffect(() => {
    if (last.current === text) return;
    last.current = text;
    if (text && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}

/** From the corner of an eye. The words say it too. */
const tintOf = (tone: Tone, colors: Colors) =>
  tone === "good" ? colors.soft : tone === "warn" ? alpha(colors.warning, 0.14) : tone === "off" ? colors.muted : undefined;

/** By how much text is larger here than it is written: what holds it grows as much. */
const useScale = () => Math.min(Math.max(useWindowDimensions().fontScale, 1), 1.4);

/**
 * Docked at the bottom for whoever owns a team. Every part has its height in
 * every state, so that nothing moves under the thumb.
 */
export function BidBar({ now, bids }: { now: LiveAuction; bids: Bids }) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const { bar, said, chosen, choose, most } = bids;
  const lot = now.live?.lot ?? null;
  useReadOut(spoken(bar));
  useReadOut(said && said.text);
  // The keyboard lies over the bar: somebody new, or a bid gone past theirs, they have to see.
  const look = lot && `${lot.seq} ${bar.tone === "warn"}`;
  useEffect(() => {
    if (look) Keyboard.dismiss();
  }, [look]);
  return (
    // At its end as the foot of a sheet, whose key then lies where this one does.
    <View testID="bid-bar" style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: tintOf(bar.tone, colors), paddingBottom: Math.max(inset.bottom, 12) + 4 }}>
      <View style={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
        <Stands now={now} bids={bids} />
        {bar.keys.length > 0 ? <Amounts rules={now.auction.rules} lot={lot} value={chosen} onChange={choose} most={most} disabled={!bar.choose} /> : null}
        <Keys bids={bids} />
      </View>
    </View>
  );
}

/**
 * The same under a player's figures, so that nobody is outbid while they read.
 * The jumps stay in the bar: an iPhone opens no sheet ("Other") over another.
 */
export function BidFoot({ now, bids }: { now: LiveAuction; bids: Bids }) {
  const colors = useColors();
  return (
    <>
      <View style={{ marginHorizontal: -8, marginTop: -4, paddingHorizontal: 8, borderRadius: radius.md, backgroundColor: tintOf(bids.bar.tone, colors) }}>
        <Stands now={now} bids={bids} />
      </View>
      <Keys bids={bids} />
    </>
  );
}

/** Who is up, how it stands, and what that means for their teams. */
function Stands({ now, bids: { bar, said, wanted } }: { now: LiveAuction; bids: Bids }) {
  const colors = useColors();
  const scale = useScale();
  const { says, small, tone } = bar;
  const teams = now.mine.length;
  /** Lines for the small text: with a key one a team, at least two; called out, what to call as well. */
  const rows = now.auction.rules.owner_bidding ? Math.max(2, teams) : teams > 1 ? 2 * teams : 3;
  const c = tone === "good" ? "onSoft" : tone === "warn" ? "warning" : "foreground";
  return (
    <View>
      {bar.player === null ? null : (
        <View style={{ height: 34 * scale, flexDirection: "row", alignItems: "center", gap: 6 }}>
          {wanted ? <Star size={17} color={colors.brand} fill={colors.brand} /> : null}
          <T v="strong" numberOfLines={1} accessibilityLabel={wanted ? `${bar.player}, on your list` : undefined} style={{ flex: 1 }}>{bar.player}</T>
          {now.line === "good" ? <Clock now={now} /> : <T v="label" c="muted">Reconnecting</T>}
        </View>
      )}
      {/* Between two players there is no name above it, and a longer sentence. */}
      <View style={{ height: (bar.player === null ? 98 : 64) * scale, justifyContent: "center" }}>
        <Swell on={typeof says === "string" ? "" : says.price}>
          {typeof says === "string" ? (
            <T testID="stands" v="heading" c={c} numberOfLines={bar.player === null ? 4 : 2} adjustsFontSizeToFit accessibilityLiveRegion="polite" accessibilityLabel={spoken(bar)}>{says}</T>
          ) : (
            // One text, which gets smaller before anything of it is cut.
            <T testID="stands" v="heading" c={tone === "off" ? "muted" : c} numberOfLines={2} adjustsFontSizeToFit accessibilityLiveRegion="polite" accessibilityLabel={spoken(bar)} style={{ lineHeight: 32 }}>
              {says.before ? `${says.before} ` : ""}
              <T v="title" c={tone === "off" ? "muted" : c} figures style={{ lineHeight: 32 }}>{says.price}</T>
              {says.after ? ` ${says.after}` : ""}
            </T>
          )}
        </Swell>
      </View>
      <View style={{ height: 19 * rows * scale, justifyContent: "center" }}>
        {said ? <T testID="tap-said" v="label" c={said.brief ? "danger" : "warning"} numberOfLines={rows} adjustsFontSizeToFit accessibilityLiveRegion="polite">{said.text}</T>
          : small.map((text, i) => <T key={i} v="small" figures numberOfLines={Math.ceil((rows - i) / small.length)} adjustsFontSizeToFit>{text}</T>)}
      </View>
    </View>
  );
}

/** Not none: taken away under a finger, the key would look held from then on. */
const NO_RIPPLE = { android_ripple: { color: "transparent", foreground: true } };

/**
 * One key, or one for each team. It is there in every state, in one place and
 * of one size: what it cannot do it says, in full contrast (`disabled` would
 * fade the reason).
 */
function Keys({ bids: { bar, onPressIn, press } }: { bids: Bids }) {
  const colors = useColors();
  const scale = useScale();
  if (bar.keys.length === 0) return null;
  const several = bar.keys.length > 1;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {bar.keys.map((key) => {
        const go = key.look === "go";
        const c = go ? "onPrimary" : key.look === "yours" ? "onSoft" : key.look === "sending" ? "muted" : "foreground";
        return (
          <Press
            key={key.team_id} testID={several ? `bid-${key.team}` : "bid"} feel={go ? "press" : null} ink={colors[c]} {...(go ? null : NO_RIPPLE)}
            onPressIn={onPressIn} onPress={() => press(key)}
            accessibilityLabel={[key.says, go && bar.player, key.team].filter(Boolean).join(", ")}
            accessibilityState={{ disabled: !go, busy: key.look === "sending" }}
            style={{
              flexGrow: 1, flexBasis: several ? "40%" : "100%", height: Math.max(several ? 76 : 66, (several ? 57 : 44) * scale + 14), alignItems: "center", justifyContent: "center",
              paddingHorizontal: 10, borderRadius: radius.lg, borderWidth: 1, borderColor: go ? colors.primary : colors.input, backgroundColor: go ? colors.primary : undefined,
            }}
          >
            {key.team ? <T v="label" c={c} numberOfLines={1}>{key.team}</T> : null}
            {go
              ? <T v="title" c={c} figures center numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: several ? 20 : 25, lineHeight: 32 }}>{key.says}</T>
              : <T v={several ? "label" : "strong"} c={c} figures center numberOfLines={2} adjustsFontSizeToFit>{key.says}</T>}
          </Press>
        );
      })}
    </View>
  );
}
