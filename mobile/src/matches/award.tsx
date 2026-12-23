import { Share2, Trophy } from "lucide-react-native";
import type { ComponentRef, ReactNode, Ref } from "react";
import { View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { Avatar, Crest } from "@/ui/avatar";
import { IconButton } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T, type TProps } from "@/ui/text";
import { alpha, radius, useColors } from "@/ui/theme";
import type { Match } from "~/lib/match-types";
import { awardMatch, type Award, type AwardFigures } from "./award-words";
import { openAward } from "./match-sheet-store";
import { P, PICTURE_WIDTH, PictureFace } from "./score-picture";

const PHOTO = 92;

/** The player in a ring, with the medal on it: as much an emblem with two letters as with a photo. */
function Medal({ size, children }: { size: number; children: ReactNode }) {
  const colors = useColors();
  const pin = Math.round(size * 0.32);
  return (
    <View style={{ width: size + 12, height: size + 12, borderRadius: size, borderWidth: 3, borderColor: colors.brand, padding: 3, backgroundColor: colors.card }}>
      {children}
      <View style={{ position: "absolute", right: -5, bottom: -5, width: pin, height: pin, borderRadius: pin, borderWidth: 3, borderColor: colors.card, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" }}>
        <Trophy size={pin * 0.5} color={colors.onBrand} strokeWidth={2.4} />
      </View>
    </View>
  );
}

/** "64*" large with "off 38" below it, then fours, sixes and strike rate by name. `Text`: the picture's does not grow. */
function FiguresLine({ of, Text = T }: { of: AwardFigures; Text?: (props: TProps) => ReactNode }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", columnGap: 20, rowGap: 8 }}>
      <View style={{ minWidth: 96 }}>
        <Text v="title" figures numberOfLines={1} style={{ fontSize: 40, lineHeight: 44 }}>{of.big}</Text>
        <Text v="small" c="muted" figures>{of.under}</Text>
      </View>
      {of.rest.map(([label, value]) => (
        <View key={label}>
          <Text v="heading" figures>{value}</Text>
          <Text v="small" c="muted">{label}</Text>
        </View>
      ))}
    </View>
  );
}

/** The player of the match, on top of a finished match. It leads to them; the button beside it sends it as a picture. */
export function AwardCard({ match, award }: { match: Match; award: Award }) {
  const colors = useColors();
  const { side } = award;
  const ground: ViewStyle = {
    backgroundColor: colors.card,
    backgroundImage: [{ type: "linear-gradient", direction: "150deg", colorStops: [{ color: alpha(colors.brand, 0.24), positions: ["0%"] }, { color: alpha(colors.brand, 0.05), positions: ["85%"] }] }],
  };
  return (
    <Card style={{ overflow: "hidden", ...ground }}>
      <View pointerEvents="none" style={{ position: "absolute", right: -26, bottom: -22, transform: [{ rotate: "-14deg" }] }}>
        <Trophy size={150} color={alpha(colors.brand, 0.09)} strokeWidth={1.6} />
      </View>
      <Press
        testID="award"
        unstable_pressDelay={SCROLL_DELAY}
        onPress={() => go(`/players/${award.userId}`)}
        accessibilityLabel={["Player of the match", award.name, award.team, award.spoken].filter(Boolean).join(", ")}
        style={{ padding: 16, gap: 16 }}
      >
        <T v="label" c="link" style={{ paddingRight: 44 }}>Player of the match</T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <Medal size={PHOTO}><Avatar name={award.name} url={award.avatarUrl} size={PHOTO} /></Medal>
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <T v="title" numberOfLines={3} style={{ fontSize: 24, lineHeight: 29 }}>{award.name}</T>
            {award.team && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Crest name={award.team} short={side?.short_name} url={side?.logo_url} size={24} />
                <T v="small" c="muted" numberOfLines={2} style={{ flex: 1 }}>{award.team}</T>
              </View>
            )}
          </View>
        </View>
        {award.figures.map((f, i) => (
          <View key={f.key} style={i > 0 && { borderTopWidth: 1, borderTopColor: alpha(colors.brand, 0.2), paddingTop: 12 }}>
            <FiguresLine of={f} />
          </View>
        ))}
      </Press>
      <View style={{ position: "absolute", top: 6, right: 6 }}>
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
            <FiguresLine of={f} Text={P} />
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
