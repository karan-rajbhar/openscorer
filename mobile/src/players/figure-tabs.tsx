import { View } from "react-native";
import { Card } from "@/ui/card";
import { Figures } from "@/ui/figures";
import { Num } from "@/ui/num";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { battingFigures, bowlingFigures, careerOf, fieldingFigures, inYear, waysOut, yearsOf, type Career, type Played } from "./figures";

interface TabProps {
  career: Career;
  /** The season these are of; null: all time. */
  year: number | null;
  /** All of them, to set the seasons side by side. */
  records: readonly Played[];
  onYear: (year: number) => void;
}

/** What a figure that not everybody knows says. */
const Says = ({ children }: { children: string }) => <T v="tiny" c="muted">{children}</T>;
const NotIn = ({ children }: { children: string }) => <T c="muted" center style={{ paddingVertical: 24 }}>{children}</T>;
const dash = (n: number | string | null) => n ?? "–";

export function Batting({ career, year, records, onYear }: TabProps) {
  const ways = waysOut(career.batting);
  if (career.batting.length === 0) return <NotIn>{`Did not bat in ${year}.`}</NotIn>;
  return (
    <>
      <Figures title={year === null ? undefined : `Season ${year}`} rows={battingFigures(career)} />
      <Says>Strike rate is runs per 100 balls. In boundaries is the share of the runs that came in fours and sixes.</Says>
      {ways.length > 0 && <Ways ways={ways} />}
      {year === null && (
        <Seasons records={records} onYear={onYear} head={["Inns", "Runs", "Avg", "SR"]} wide={[38, 44, 48, 48]} rowOf={({ batting, figures: f }) => (batting.length ? [f.innings, f.runs, dash(f.average), dash(f.strikeRate)] : null)} />
      )}
    </>
  );
}

export function Bowling({ career, year, records, onYear }: TabProps) {
  return (
    <>
      {career.bowled ? (
        <>
          <Figures title={year === null ? undefined : `Season ${year}`} rows={bowlingFigures(career)} />
          <Says>Average is runs for each wicket, economy runs an over, strike rate balls for each wicket.</Says>
        </>
      ) : <NotIn>{`Did not bowl in ${year}.`}</NotIn>}
      <Fielding career={career} />
      {year === null && (
        <Seasons records={records} onYear={onYear} head={["Overs", "Wkts", "Econ", "Best"]} wide={[44, 40, 46, 48]} rowOf={({ bowled, figures: f }) => (bowled ? [f.overs, f.wickets, dash(f.economy), dash(f.best)] : null)} />
      )}
    </>
  );
}

/** With the bowling; with the batting of who never bowls. */
export function Fielding({ career }: { career: Career }) {
  const rows = fieldingFigures(career);
  return rows ? <Figures title="In the field" rows={rows} /> : null;
}

function Ways({ ways }: { ways: ReturnType<typeof waysOut> }) {
  const colors = useColors();
  const outs = ways.reduce((n, w) => n + w.count, 0);
  return (
    <Card style={{ padding: 16, gap: 10 }}>
      <T v="strong">How out</T>
      {ways.map((w) => (
        <View key={w.way} accessible accessibilityLabel={`${w.way}: ${w.count} of ${outs}`} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <T v="small" numberOfLines={2} style={{ width: "42%" }}>{w.way}</T>
          <View style={{ flex: 1, height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.muted }}>
            <View style={{ width: `${(w.count / outs) * 100}%`, height: 8, borderRadius: 4, backgroundColor: colors.series1 }} />
          </View>
          <Num w={28} v="label">{w.count}</Num>
        </View>
      ))}
    </Card>
  );
}

/** Season by season; a tap opens one on every tab. */
function Seasons({ records, onYear, head, wide, rowOf }: Pick<TabProps, "records" | "onYear"> & { head: string[]; wide: number[]; rowOf: (career: Career) => (string | number)[] | null }) {
  const colors = useColors();
  const rows = yearsOf(records).flatMap((year) => { const row = rowOf(careerOf(inYear(records, year))); return row ? [{ year, row }] : []; });
  if (rows.length < 2) return null;
  const line = { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16 } as const;
  return (
    <Card style={{ overflow: "hidden" }}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ ...line, minHeight: 36, backgroundColor: colors.muted }}>
        <T v="tiny" c="muted" style={{ flex: 1 }}>Season</T>
        {head.map((h, i) => <Num key={h} w={wide[i]} v="tiny" c="muted">{h}</Num>)}
      </View>
      {rows.map(({ year, row }, i) => (
        <Press key={year} unstable_pressDelay={SCROLL_DELAY} feel="tick" onPress={() => onYear(year)} accessibilityLabel={`${year}: ${row.map((v, n) => `${head[n]} ${v}`).join(", ")}`}>
          <View style={{ ...line, minHeight: 48, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
            <T v="label" figures style={{ flex: 1 }}>{year}</T>
            {row.map((v, n) => <Num key={head[n]} w={wide[n]} v="small">{v}</Num>)}
          </View>
        </Press>
      ))}
    </Card>
  );
}
