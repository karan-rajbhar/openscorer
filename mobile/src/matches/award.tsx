import { Share2, Trophy, type LucideIcon } from "lucide-react-native";
import type { ComponentRef, ReactNode, Ref } from "react";
import { View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { Avatar, PictureFace } from "@/ui/avatar";
import { IconButton } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { alpha, radius, useColors, useIsDark } from "@/ui/theme";
import type { Match } from "~/lib/match-types";
import { awardMatch, type Award, type AwardFigures } from "./award-words";
import { openAward } from "./match-sheet-store";
import { P, PICTURE_WIDTH } from "./score-picture";

const PHOTO = 52;

/** The player in a ring, with the medal on it: as much an emblem with two letters as with a photo. */
export function Medal({ size, icon: Icon = Trophy, children }: { size: number; icon?: LucideIcon; children: ReactNode }) {
  const colors = useColors();
  const pin = Math.max(24, Math.round(size * 0.32));
  return (
    <View style={{ width: size + 12, height: size + 12, borderRadius: size, borderWidth: 3, borderColor: colors.brand, padding: 3, backgroundColor: colors.card }}>
      {children}
      <View style={{ position: "absolute", right: -5, bottom: -5, width: pin, height: pin, borderRadius: pin, borderWidth: 3, borderColor: colors.card, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" }}>
        <Icon size={pin * 0.5} color={colors.onBrand} strokeWidth={2.4} />
      </View>
    </View>
  );
}

/** The picture's: "64*" large with "off 38" below it, then fours, sixes and strike rate by name. */
function Figures({ of }: { of: AwardFigures }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", columnGap: 20, rowGap: 8 }}>
      <View style={{ minWidth: 96 }}>
        <P v="title" figures numberOfLines={1} style={{ fontSize: 40, lineHeight: 44 }}>{of.big}</P>
        <P v="small" c="muted" figures>{of.under}</P>
      </View>
      {of.rest.map(([label, value]) => (
        <View key={label}>
          <P v="heading" figures>{value}</P>
          <P v="small" c="muted">{label}</P>
        </View>
      ))}
    </View>
  );
}

/**
 * The player of the match, on top of a finished match, low enough to leave
 * the innings in sight. It leads to them; the button beside it sends it as a
 * picture, which has the room this has not.
 */
export function AwardCard({ match, award }: { match: Match; award: Award }) {
  const colors = useColors();
  const dark = useIsDark();
  const ground: ViewStyle = {
    // A gradient begins anew under a line that cannot be seen.
    borderWidth: dark ? 1 : 0,
    backgroundColor: colors.card,
    backgroundImage: [{ type: "linear-gradient", direction: "120deg", colorStops: [{ color: alpha(colors.brand, 0.2), positions: ["0%"] }, { color: alpha(colors.brand, 0.04), positions: ["80%"] }] }],
  };
  return (
    <Card style={{ overflow: "hidden", ...ground }}>
      <Press
        testID="award"
        unstable_pressDelay={SCROLL_DELAY}
        onPress={() => go(`/players/${award.userId}`)}
        accessibilityLabel={["Player of the match", award.name, award.team, award.spoken].filter(Boolean).join(", ")}
        style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 14, paddingVertical: 12 }}
      >
        <Medal size={PHOTO}><Avatar name={award.name} url={award.avatarUrl} size={PHOTO} /></Medal>
        <View style={{ flex: 1, minWidth: 0 }}>
          {/* Clear of the button in the corner. */}
          <View style={{ paddingRight: 32 }}>
            <T v="tiny" c="link">Player of the match</T>
            <T v="heading" numberOfLines={2}>{award.name}</T>
            {award.team && <T v="small" c="muted" numberOfLines={2}>{award.team}</T>}
          </View>
          {award.figures.map((f) => (
            <T key={f.key} v="small" c="muted" figures style={{ lineHeight: 24 }}>
              <T v="heading" figures>{f.big}</T>{`  ${f.row}`}
            </T>
          ))}
        </View>
      </Press>
      <View style={{ position: "absolute", top: 2, right: 2 }}>
        <IconButton icon={Share2} label="Share the player of the match" onPress={() => openAward(match)} />
      </View>
    </Card>
  );
}

/** The same to send to a group: the same on every phone, only lines and words, no shadows, which a picture loses. */
export function AwardPicture({ match, award, ref, onLayout }: { match: Match; award: Award; ref?: Ref<ComponentRef<typeof View>>; onLayout?: (e: LayoutChangeEvent) => void }) {
  const colors = useColors();
  const { teams, result, foot } = awardMatch(match);
  return (
    <View ref={ref} collapsable={false} onLayout={onLayout} style={{ width: PICTURE_WIDTH, padding: 14, gap: 12, backgroundColor: colors.background }}>
      <View style={{ backgroundColor: colors.soft, borderRadius: radius.lg, padding: 18, gap: 16, alignItems: "center" }}>
        <P v="strong" c="onSoft">Player of the match</P>
        <Medal size={132}><PictureFace round name={award.name} url={award.avatarUrl} size={132} /></Medal>
        <View style={{ alignItems: "center", gap: 6 }}>
          <P v="title" center numberOfLines={3}>{award.name}</P>
          {award.team && <P v="small" center numberOfLines={2}>{award.team}</P>}
        </View>
        {award.figures.map((f) => (
          <View key={f.key} style={{ alignSelf: "stretch", borderRadius: radius.md, padding: 14, backgroundColor: colors.card }}>
            <Figures of={f} />
          </View>
        ))}
      </View>
      <View style={{ paddingHorizontal: 4, gap: 2 }}>
        <P v="strong" numberOfLines={2}>{teams}</P>
        {result ? <P v="small" c="muted" numberOfLines={2}>{result}</P> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 }}>
        <P v="tiny" c="muted" numberOfLines={1} style={{ flex: 1 }}>{foot}</P>
        <P v="tiny" c="link">openscorer.in</P>
      </View>
    </View>
  );
}
