import { Image } from "expo-image";
import { Check, Palette } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, View, type ViewStyle } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { play } from "@/bridge/haptics";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { List, Row, SectionTitle } from "@/ui/list";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { OVERLAY_THEMES, type OwnColours } from "~/components/overlay/overlay-themes";
import type { Match } from "~/lib/match-types";
import { ALIKE, alike, COLOUR_PAIRS, colourOf, lookPicture, OWN_TWO, sameColours, teamPairs, THE_LOOKS } from "~/lib/overlay/choices";
import { LAYOUTS } from "~/lib/overlay/desk";
import { sceneOf, type SceneLayout } from "~/lib/overlay-state";
import { lookOf } from "./on-air";
import type { Desk } from "./use-desk";

/** How a stream looks, chosen with pictures. The site has its own (`~/components/overlay/look-pickers.tsx`), from the same lists. */

/** A look's bar and one of its cards. Its name stands beside it: nothing to read out. */
export function LookPicture({ look, width = "100%" }: { look: string; width?: number | "100%" }) {
  const colors = useColors();
  return <Image source={{ uri: `${SITE_URL}${lookPicture(look)}` }} contentFit="cover" transition={120} accessible={false} style={{ width, aspectRatio: 16 / 9, borderRadius: width === "100%" ? radius.sm : 6, backgroundColor: colors.muted }} />;
}

/** One is chosen, with an edge that is always as wide: nothing moves. */
const useBox = () => {
  const colors = useColors();
  return (on: boolean): ViewStyle => ({ borderWidth: 2, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.soft : colors.card });
};

/** Always as wide: a name beside it does not take another line while it is sent. */
const Wait = ({ on, children }: { on: boolean; children?: ReactNode }) => {
  const colors = useColors();
  return <View style={{ width: 20, alignItems: "center" }}>{on ? <ActivityIndicator size="small" color={colors.brand} /> : children}</View>;
};

/** The looks there are. A tap changes the stream at once. */
export function Looks({ desk: { now, goes, choose } }: { desk: Desk }) {
  const colors = useColors();
  const box = useBox();
  const look = lookOf(now);
  return (
    <>
      {now?.scene.colours ? <T v="small" c="muted">Here in their own colours. Your stream keeps the two you chose.</T> : null}
      <View accessibilityRole="radiogroup" accessibilityLabel="The look" style={{ gap: 12 }}>
        {OVERLAY_THEMES.map(({ id, label, description }) => {
          const on = id === look;
          return (
            <Press key={id} testID={`look-${id}`} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${label}, ${description}`} onPress={() => { if (!on) { play("tick"); choose({ type: "SET_THEME", theme: id }, label); } }} style={{ padding: 8, gap: 8, borderRadius: radius.md, ...box(on) }}>
              <LookPicture look={id} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4, paddingBottom: 4 }}>
                <View style={{ flex: 1 }}>
                  <T v="strong">{label}</T>
                  <T v="small" c="muted">{description}</T>
                </View>
                <Wait on={goes(label)}>{on ? <Check size={20} color={colors.foreground} /> : null}</Wait>
              </View>
            </Press>
          );
        })}
      </View>
    </>
  );
}

/** Two colours side by side, the first one first; none: the look's own. */
export function Dots({ colours }: { colours: OwnColours | null }) {
  const colors = useColors();
  return (
    <View style={{ width: 38, flexDirection: "row", justifyContent: "center" }}>
      {colours ? [colours.primary, colours.accent].map((colour, i) => <View key={i} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.input, backgroundColor: colour, marginLeft: i ? -6 : 0 }} />) : <Palette size={21} color={colors.mutedText} />}
    </View>
  );
}

/** The look's own colours, a team's, a ready pair, or two by their codes. */
export function Colours({ match, desk }: { match: Pick<Match, "team1" | "team2">; desk: Desk }) {
  const { now, goes, choose } = desk;
  const used = sceneOf({}, now?.scene).colours;
  const row = (id: string, name: string, colours: OwnColours | null) => {
    const on = sameColours(used, colours);
    return <Row key={id} testID={`colours-${id}`} lead={<Dots colours={colours} />} title={name} chosen={on} end={<Wait on={goes(name)} />} onPress={() => { if (!on) choose({ type: "SET_COLOURS", colours }, name); }} />;
  };
  return (
    <>
      <List>
        {row("own", THE_LOOKS, null)}
        {[...teamPairs([match.team1, match.team2]), ...COLOUR_PAIRS].map(({ id, name, colours }) => row(id, name, colours))}
      </List>
      <OwnTwo used={used} desk={desk} />
    </>
  );
}

const EITHER = [{ which: "primary", label: "First colour" }, { which: "accent", label: "Second colour" }] as const;

/** Nothing is sent before both codes are whole. */
function OwnTwo({ used, desk: { goes, choose } }: { used: OwnColours | null; desk: Desk }) {
  const colors = useColors();
  // What was typed; until then what is on the stream, whoever changed it.
  const [typed, setTyped] = useState<Partial<OwnColours>>({});
  const codes = { ...(used ?? COLOUR_PAIRS[0]!.colours), ...typed };
  const primary = colourOf(codes.primary);
  const accent = colourOf(codes.accent);
  const both = primary && accent ? { primary, accent } : null;
  return (
    <>
      <SectionTitle title={OWN_TWO} />
      {EITHER.map(({ which, label }) => (
        <View key={which} style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Field testID={`colour-${which}`} label={label} value={codes[which]} onChangeText={(code) => setTyped({ ...typed, [which]: code })} maxLength={9} autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType="done" />
          </View>
          <View style={{ width: 50, height: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.input, backgroundColor: colourOf(codes[which]) ?? colors.muted }} />
        </View>
      ))}
      <T v="small" c="muted">A code looks like #0f4c81</T>
      {both && alike(both) ? <T v="small" c="warning" accessibilityLiveRegion="polite">{ALIKE}</T> : null}
      <Button testID="use-colours" wide label="Use these two" busy={goes(OWN_TWO)} disabled={!both || sameColours(both, used)} onPress={() => both && choose({ type: "SET_COLOURS", colours: both }, OWN_TWO)} />
    </>
  );
}

/** The bar on the picture, about as large as it is there. */
const BAR: Record<SceneLayout, ViewStyle> = {
  bottom: { left: "4%", right: "4%", bottom: "6%", height: "17%" },
  top: { left: "4%", right: "4%", top: "6%", height: "17%" },
  compact: { left: "4%", bottom: "6%", width: "38%", height: "30%" },
};

/** Where the score bar sits, each place with a drawing of it. */
export function Places({ label: of, value, onPick }: { label: string; value: SceneLayout; onPick: (layout: SceneLayout) => void }) {
  const colors = useColors();
  const box = useBox();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={of} style={{ flexDirection: "row", gap: 8 }}>
      {LAYOUTS.map(({ id, label }) => {
        const on = id === value;
        return (
          <Press key={id} testID={`place-${id}`} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={() => { if (!on) { play("tick"); onPick(id); } }} style={{ flex: 1, padding: 6, gap: 6, borderRadius: radius.md, ...box(on) }}>
            <View style={{ aspectRatio: 16 / 9, borderRadius: 6, backgroundColor: colors.muted }}>
              <View style={[{ position: "absolute", borderRadius: 2, backgroundColor: colors.foreground }, BAR[id]]} />
            </View>
            <T v="label" center numberOfLines={1} adjustsFontSizeToFit>{label}</T>
          </Press>
        );
      })}
    </View>
  );
}
