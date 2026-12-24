import { useIsFocused } from "expo-router";
import { Fragment, memo, useState, type ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List } from "@/ui/list";
import { Press } from "@/ui/press";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { goingOn, sidesInBattingOrder } from "~/lib/cricket";
import { useLiveListMatch } from "~/lib/hooks/useMatchQueries";
import type { MatchSide } from "~/lib/match-lines";
import type { Match } from "~/lib/match-types";
import { cardNote, cardSaid } from "./card-words";
import { BESIDE } from "./match-card";
import { openMatchMenu } from "./match-sheet-store";
import { isLive, isQuiet } from "./match-words";
import { byDay, endOf, ROWS_AT_ONCE, scoreOf, whereOf } from "./row-words";
import { useLineDown } from "./use-line-down";

interface MatchRowsProps {
  matches: Match[];
  /** Off where the page has said the day already. */
  headings?: boolean;
  /** Not under days: each says its own, and the ground in full. Where one of many is looked for. */
  dated?: boolean;
  /** A control at the right of each row, beside what opens the match. */
  end?: (match: Match) => ReactNode;
  /** Told which match is opened. */
  onOpen?: (match: Match) => void;
}

/** Many matches: a line for each, under its day, in the order given. */
export function MatchRows({ matches, dated = false, headings = !dated, end, onOpen }: MatchRowsProps) {
  // The rest waits to be asked for.
  const [shown, setShown] = useState(ROWS_AT_ONCE);
  const front = useIsFocused();
  const some = matches.slice(0, shown);
  const days = headings ? byDay(some) : some.length ? [{ day: "", matches: some }] : [];
  return days.length ? (
    <View style={{ gap: 10 }}>
      {days.map(({ day, matches: listed }) => (
        <Fragment key={day}>
          {day ? <T v="label" c={day === "Live" ? "danger" : "muted"} accessibilityRole="header" style={{ paddingTop: 4 }}>{day}</T> : null}
          {/* Only a live row is drawn again when the page comes to the front or goes behind. */}
          <List>{listed.map((m) => <MatchRow key={m.id} match={m} listen={front || !isLive(m)} dated={dated} end={end?.(m)} onOpen={onOpen} />)}</List>
        </Fragment>
      ))}
      {matches.length > shown ? <Button wide look="soft" label="Show more" onPress={() => setShown(shown + ROWS_AT_ONCE)} /> : null}
    </View>
  ) : null;
}

/** A live one follows its score by itself, while it can be seen. Held, it says what else there is. */
const MatchRow = memo(function MatchRow({ match: stored, listen, dated, end, onOpen }: Pick<MatchRowsProps, "dated" | "onOpen"> & { match: Match; listen: boolean; end?: ReactNode }) {
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  const match = useLiveListMatch(stored, listen);
  const down = useLineDown(match, listen);
  const sides = sidesInBattingOrder(match) as MatchSide[];
  const live = isLive(match);
  const where = dated ? whereOf(match) : "";
  const on = goingOn(match);
  // Too narrow for a whole name beside the score: the short one.
  const tight = width / Math.min(fontScale, 1.4) < 340;
  const grown = Math.min(fontScale, 1.2);
  const hold = () => openMatchMenu(match);
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Press
        onPress={() => { onOpen?.(match); go(`/matches/${match.id}`); }}
        onLongPress={hold}
        accessibilityActions={[{ name: "longpress", label: "Show more for this match" }]}
        onAccessibilityAction={hold}
        accessibilityLabel={cardSaid(match, sides, cardNote(match, sides, match.status === "scheduled" ? undefined : where), down)}
        style={{ flex: 1 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 14, paddingRight: end ? 6 : 14, paddingVertical: 10 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            {sides.map((side) => {
              const quiet = isQuiet(match, side);
              const score = scoreOf(match, side);
              return (
                <View key={side.team.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Crest name={side.team.name} short={side.team.short_name} url={side.team.logo_url} size={22} />
                  {/* Two innings' scores go below a name that would not be whole beside them. */}
                  <View style={{ ...BESIDE, flex: 1, columnGap: 8 }}>
                    <T v={quiet ? "body" : "strong"} c={quiet ? "muted" : "foreground"} numberOfLines={1} style={{ flexGrow: 1, flexShrink: 1, flexBasis: side.earlier?.length ? "auto" : 0 }}>{(tight && side.team.short_name?.trim()) || side.team.name}</T>
                    {score ? <T v={quiet ? "body" : "strong"} c={quiet ? "muted" : live ? "danger" : "foreground"} figures style={{ flexShrink: 1, textAlign: "right" }}>{score}</T> : null}
                  </View>
                </View>
              );
            })}
            {on ? <T v="tiny" c="muted" style={{ marginLeft: 30 }}>{on}</T> : null}
            {where ? <T v="tiny" c="muted" numberOfLines={1} style={{ marginLeft: 30 }}>{where}</T> : null}
          </View>
          {/* As wide in every row, so that the scores stand under each other. */}
          <View style={{ alignSelf: "stretch", width: 80 * grown, borderLeftWidth: 1, borderLeftColor: colors.border, alignItems: "flex-end", justifyContent: "center", gap: 3 }}>
            {endOf(match, !dated, down).map(({ words, strong }) => (
              <T key={words} v={strong ? "label" : "tiny"} c={down ? "warning" : live ? "danger" : strong ? "foreground" : "muted"} figures numberOfLines={1} maxFontSizeMultiplier={1.2} style={match.status === "scheduled" && { paddingLeft: 8 }}>{words}</T>
            ))}
          </View>
        </View>
      </Press>
      {end}
    </View>
  );
});

/** Where rows are about to be. */
export const MatchRowsBone = ({ rows = 4 }: { rows?: number }) => (
  <List>
    {Array.from({ length: rows }, (_, i) => (
      <View key={i} style={{ gap: 6, paddingHorizontal: 14, paddingVertical: 12 }}>
        <Bone height={16} width="62%" />
        <Bone height={16} width="48%" />
      </View>
    ))}
  </List>
);
