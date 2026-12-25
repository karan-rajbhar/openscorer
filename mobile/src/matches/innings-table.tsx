import { CircleDot } from "lucide-react-native";
import { Fragment, useState, type ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { Crest } from "@/ui/avatar";
import { Bat } from "@/ui/bat";
import { go } from "@/ui/go";
import { Num } from "@/ui/num";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T, type TProps } from "@/ui/text";
import { alpha, TOUCH, useColors } from "@/ui/theme";
import type { ReportInnings } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";
import { batterSaid, bowlerSaid, inningsSaid, paceOf, type BatterRow, type BowlerRow, type Role } from "./innings-card";
import { plainOvers } from "./match-words";

/**
 * Room for a column's longest figure: "100*", "200", "600.0". The same for who
 * bats and who bowls, on every tab, so that the figures of both stand in line.
 */
const WIDTH = [38, 28, 28, 22, 42];

/** The lines of a table on a card. */
export function useLines() {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  // In large letters the figures get a line of their own below the name, where they can grow too. Android's 130 % is 1.29999995.
  const below = fontScale > 1.29;
  const line = { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 16, minHeight: TOUCH, borderTopWidth: 1, borderTopColor: colors.border } as const;
  return { line, head: { ...line, minHeight: 32, borderTopWidth: 0, backgroundColor: colors.muted } as const, below, most: below ? 1.4 : 1.12, fontScale };
}

/** A row that leads to its player, unless nobody knows who that is. */
export function ToPlayer({ id, said, children }: { id: string | null | undefined; said: string; children: ReactNode }) {
  return id ? <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => go(`/players/${id}`)} accessibilityLabel={said}>{children}</Press> : <View accessible accessibilityLabel={said}>{children}</View>;
}

/** Five figures, each in its column. */
function Cells({ of, look }: { of: readonly (string | number)[]; look: (column: number) => TProps }) {
  const { most, fontScale } = useLines();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 2 }}>
      {of.map((figure, i) => <Num key={i} w={WIDTH[i]! * Math.min(fontScale, most)} maxFontSizeMultiplier={most} {...look(i)}>{figure}</Num>)}
    </View>
  );
}

/** What the columns are. Each row says it in words, so nobody has to hear this. */
function Heads({ title, of }: { title: string; of: readonly string[] }) {
  const { head, below } = useLines();
  return (
    <View style={head} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <T v="tiny" c="muted" numberOfLines={1} style={{ flex: 1 }}>{below ? "" : title}</T>
      <Cells of={of} look={() => ({ v: "tiny", c: "muted" })} />
    </View>
  );
}

interface PlayerRowProps {
  id: string | null; name: string; role?: Role; said: string; figures: readonly (string | number)[];
  /** The column that counts, and whether it is something to be proud of. */
  main: number; good: boolean;
  /** Beside the name, and below it. */
  lead?: ReactNode; under?: ReactNode;
  quiet?: boolean;
  /** A tap opens something below, and does not lead to the player. */
  opens?: { open: boolean; onPress: () => void };
}

function PlayerRow({ id, name, role, said, figures, main, good, lead, under, quiet = false, opens }: PlayerRowProps) {
  const { line, below } = useLines();
  const row = (
    <View style={[line, { paddingVertical: 8 }, below && { flexDirection: "column", alignItems: "stretch", gap: 6 }]}>
      <View style={[{ flexDirection: "row", alignItems: "center", gap: 4 }, !below && { flex: 1 }]}>
        {lead}
        <View style={{ flex: 1 }}>
          {/* A line more for the mark: behind a long name it would be what is cut. */}
          <T v="label" c={quiet ? "muted" : "foreground"} numberOfLines={role ? 3 : 2}>{name}{role ? <T v="tiny" c="muted">{role.mark}</T> : null}</T>
          {under}
        </View>
      </View>
      <Cells of={figures} look={(i) => (i === main ? { v: "strong", c: good ? "link" : quiet ? "muted" : "foreground" } : { v: "small", c: quiet || i === 4 ? "muted" : "foreground" })} />
    </View>
  );
  if (!opens) return <ToPlayer id={id} said={said}>{row}</ToPlayer>;
  return <Press unstable_pressDelay={SCROLL_DELAY} onPress={opens.onPress} accessibilityLabel={said} accessibilityState={{ expanded: opens.open }}>{row}</Press>;
}

/** Who batted, each with how it ended; at the crease the bat says who faces. */
export function Batters({ rows }: { rows: readonly BatterRow[] }) {
  const colors = useColors();
  if (rows.length === 0) return null;
  return (
    <>
      <Heads title="Batter" of={["R", "B", "4s", "6s", "SR"]} />
      {rows.map((b) => (
        <PlayerRow
          key={b.userId ?? b.name}
          id={b.userId} name={b.name} role={b.role} said={batterSaid(b)}
          figures={[`${b.runs}${b.notOut ? "*" : ""}`, b.balls, b.fours, b.sixes, b.strikeRate]}
          main={0} good={b.runs >= 50}
          lead={b.facing !== undefined && <Bat size={16} color={b.facing ? colors.link : alpha(colors.mutedText, 0.35)} />}
          // Never cut: this is where it says how they were out.
          under={b.dismissalShort && <T v="tiny" c={b.notOut ? "success" : "muted"}>{b.dismissalShort}</T>}
        />
      ))}
    </>
  );
}

/** Who bowled; while it is played, who bowls now and, quieter, who does from the other end. `more`: what a tap opens below one of them. */
export function Bowlers({ rows, more }: { rows: readonly BowlerRow[]; more?: (row: BowlerRow) => ReactNode }) {
  const colors = useColors();
  const [open, setOpen] = useState<string | null>(null);
  if (rows.length === 0) return null;
  return (
    <>
      <Heads title="Bowler" of={["O", "M", "R", "W", "Econ"]} />
      {rows.map((b) => (
        <Fragment key={b.userId ?? b.name}>
          <PlayerRow
            id={b.userId} name={b.name} role={b.role} said={bowlerSaid(b)}
            figures={[plainOvers(b.overs), b.maidens, b.runs, b.wickets, b.economy]}
            main={3} good={b.wickets >= 3} quiet={b.bowling === false}
            lead={b.bowling !== undefined && <CircleDot size={16} color={b.bowling ? colors.link : alpha(colors.mutedText, 0.35)} />}
            opens={more && b.userId ? { open: open === b.userId, onPress: () => setOpen(open === b.userId ? null : b.userId) } : undefined}
          />
          {more && b.userId && open === b.userId ? more(b) : null}
        </Fragment>
      ))}
    </>
  );
}

/** Whose innings it is and what came of it; it leads to the team. */
export function InningsHead({ team, inn, note = null, won = false, extra = false }: { team: Match["team1"]; inn: ReportInnings; note?: string | null; won?: boolean; extra?: boolean }) {
  const { below } = useLines();
  const pace = paceOf(inn, extra);
  const said = pace && <T v="small" c="muted" figures>{pace}</T>;
  return (
    <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => go(`/teams/${team.id}`)} accessibilityLabel={inningsSaid(inn, note, won)}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
        <Crest name={team.name} short={team.short_name} url={team.logo_url} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="strong" numberOfLines={2}>{team.name}</T>
          {note ? <T v="small" c="muted" figures>{note}</T> : null}
          {won && <T v="small" c="success">Won</T>}
          {below && said}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <T v="heading" figures>{inn.score}</T>
          {!below && said}
        </View>
      </View>
    </Press>
  );
}
