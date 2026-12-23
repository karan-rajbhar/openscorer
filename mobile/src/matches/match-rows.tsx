import { Fragment, memo, useState, type ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List } from "@/ui/list";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { sidesInBattingOrder } from "~/lib/cricket";
import { useLiveListMatch } from "~/lib/hooks/useMatchQueries";
import type { MatchSide } from "~/lib/match-lines";
import type { Match } from "~/lib/match-types";
import { cardSaid } from "./card-words";
import { openMatchMenu } from "./match-sheet-store";
import { isLive, isQuiet, matchNote } from "./match-words";
import { byDay, endOf, scoreOf } from "./row-words";

/** Two screens of them. All are drawn at once inside a page that scrolls, so the rest waits to be asked for. */
const STEP = 20;

interface MatchRowsProps {
  matches: Match[];
  /** Off where the page has said the day already. */
  headings?: boolean;
  /** A control at the right of each row, beside what opens the match. */
  end?: (match: Match) => ReactNode;
}

/** Many matches: a line for each, under its day, in the order given. */
export function MatchRows({ matches, headings = true, end }: MatchRowsProps) {
  const [shown, setShown] = useState(STEP);
  const some = matches.slice(0, shown);
  const days = headings ? byDay(some) : some.length ? [{ day: "", matches: some }] : [];
  return days.length ? (
    <View style={{ gap: 10 }}>
      {days.map(({ day, matches: listed }) => (
        <Fragment key={day}>
          {day ? <T v="label" c={day === "Live" ? "danger" : "muted"} accessibilityRole="header" style={{ paddingTop: 4 }}>{day}</T> : null}
          <List>{listed.map((m) => <MatchRow key={m.id} match={m} end={end?.(m)} />)}</List>
        </Fragment>
      ))}
      {matches.length > shown ? <Button wide look="soft" label="Show more" onPress={() => setShown(shown + STEP)} /> : null}
    </View>
  ) : null;
}

/** A live one follows its score by itself. Held, it says what else there is. */
const MatchRow = memo(function MatchRow({ match: stored, end }: { match: Match; end?: ReactNode }) {
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  const match = useLiveListMatch(stored);
  const sides = sidesInBattingOrder(match) as MatchSide[];
  const live = isLive(match);
  // Too narrow for a whole name beside the score: the short one.
  const tight = width / Math.min(fontScale, 1.4) < 340;
  const grown = Math.min(fontScale, 1.2);
  const hold = () => openMatchMenu(match);
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Press
        onPress={() => go(`/matches/${match.id}`)}
        onLongPress={hold}
        accessibilityActions={[{ name: "longpress", label: "Show more for this match" }]}
        onAccessibilityAction={hold}
        accessibilityLabel={cardSaid(match, sides, matchNote(match, sides))}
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
                  <T v={quiet ? "body" : "strong"} c={quiet ? "muted" : "foreground"} numberOfLines={1} style={{ flex: 1 }}>{(tight && side.team.short_name?.trim()) || side.team.name}</T>
                  {score ? <T v={quiet ? "body" : "strong"} c={quiet ? "muted" : live ? "danger" : "foreground"} figures>{score}</T> : null}
                </View>
              );
            })}
          </View>
          {/* As wide in every row, so that the scores stand under each other. */}
          <View style={{ alignSelf: "stretch", width: 80 * grown, borderLeftWidth: 1, borderLeftColor: colors.border, alignItems: "flex-end", justifyContent: "center", gap: 3 }}>
            {endOf(match).map(({ words, strong }) => (
              <T key={words} v={strong ? "label" : "tiny"} c={live ? "danger" : strong ? "foreground" : "muted"} figures numberOfLines={1} maxFontSizeMultiplier={1.2}>{words}</T>
            ))}
          </View>
        </View>
      </Press>
      {end}
    </View>
  );
});
