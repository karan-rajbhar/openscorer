import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { Num } from "@/ui/num";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { alpha, useColors } from "@/ui/theme";
import { allInnings, type ReportInnings } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";
import { inningsChoices } from "./ball-feed";
import { batterSaid, fallenOf, openInnings, paceOf, standsOf, type FallenRow, type StandRow } from "./innings-card";
import { InningsTabs } from "./innings-tabs";

/** One innings at a time, as on paper: batting, bowling, wickets, and who batted together. */
export function Scorecard({ match }: { match: Match }) {
  const all = allInnings(match);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = all.find((i) => i.id === picked) ?? openInnings(match);
  const stored = match.innings?.find((i) => i.id === shown?.id);
  if (!shown || !stored) return <T c="muted" center>No innings yet.</T>;
  return (
    <>
      <InningsTabs items={inningsChoices(match)} value={shown.id} onChange={setPicked} />
      <Batting inn={shown} pace={paceOf(shown, all.length > 2)} />
      {shown.bowlers.length > 0 && <Bowling inn={shown} />}
      <Fallen rows={fallenOf(match, stored)} />
      <Stands rows={standsOf(match, stored)} />
    </>
  );
}

const useLines = () => {
  const colors = useColors();
  const line = { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 16, minHeight: 48, borderTopWidth: 1, borderTopColor: colors.border } as const;
  return { line, head: { ...line, minHeight: 36, borderTopWidth: 0, backgroundColor: colors.muted } as const };
};

/** A row that leads to its player, unless nobody knows who that is. */
function ToPlayer({ id, said, children }: { id: string | null; said: string; children: ReactNode }) {
  return id ? <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => go(`/players/${id}`)} accessibilityLabel={said}>{children}</Press> : <View accessible accessibilityLabel={said}>{children}</View>;
}

function Batting({ inn, pace }: { inn: ReportInnings; pace: string }) {
  const { line, head } = useLines();
  return (
    <Card style={{ overflow: "hidden" }}>
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="strong" numberOfLines={2}>{inn.team.name}</T>
          {pace ? <T v="small" c="muted" figures>{pace}</T> : null}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <T v="heading" figures>{inn.score}</T>
          <T v="small" c="muted" figures>{inn.overs} ov</T>
        </View>
      </View>
      {inn.batters.length > 0 && (
        <View style={head}>
          <T v="tiny" c="muted" style={{ flex: 1 }}>Batter</T>
          <Num v="tiny" c="muted">R</Num><Num v="tiny" c="muted">B</Num><Num v="tiny" c="muted">4s</Num><Num v="tiny" c="muted">6s</Num><Num w={46} v="tiny" c="muted">SR</Num>
        </View>
      )}
      {inn.batters.map((b) => (
        <ToPlayer key={b.userId ?? b.name} id={b.userId} said={batterSaid(b)}>
          <View style={{ ...line, paddingVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <T v="label" numberOfLines={2}>{b.name}</T>
              {/* Never cut: this is where it says how they were out. */}
              <T v="tiny" c={b.notOut ? "success" : "muted"}>{b.dismissal}</T>
            </View>
            <Num v="strong">{b.runs}</Num><Num v="small">{b.balls}</Num><Num v="small">{b.fours}</Num><Num v="small">{b.sixes}</Num><Num w={46} v="small" c="muted">{b.strikeRate}</Num>
          </View>
        </ToPlayer>
      ))}
      {inn.batters.length > 0 && (
        <View style={line}>
          <T v="label" style={{ flex: 1 }}>Extras</T>
          <T v="small" c="muted">{inn.extras.detail}</T>
          <Num v="strong">{inn.extras.total}</Num>
        </View>
      )}
      {inn.didNotBat.length > 0 && !inn.forfeited && (
        <View style={{ ...line, paddingVertical: 10 }}>
          <T v="small" c="muted" style={{ flex: 1 }}>{inn.inProgress ? "Yet to bat" : "Did not bat"}: {inn.didNotBat.join(", ")}</T>
        </View>
      )}
    </Card>
  );
}

function Bowling({ inn }: { inn: ReportInnings }) {
  const { line, head } = useLines();
  return (
    <Card style={{ overflow: "hidden" }}>
      <View style={head}>
        <T v="tiny" c="muted" style={{ flex: 1 }}>Bowler</T>
        <Num w={46} v="tiny" c="muted">O</Num><Num v="tiny" c="muted">M</Num><Num v="tiny" c="muted">R</Num><Num v="tiny" c="muted">W</Num><Num w={46} v="tiny" c="muted">Econ</Num>
      </View>
      {inn.bowlers.map((b) => (
        <ToPlayer key={b.userId ?? b.name} id={b.userId} said={`${b.name}, ${b.wickets} for ${b.runs} in ${b.overs} overs, economy ${b.economy}`}>
          <View style={line}>
            <T v="label" numberOfLines={2} style={{ flex: 1 }}>{b.name}</T>
            <Num w={46} v="small">{b.overs}</Num><Num v="small">{b.maidens}</Num><Num v="small">{b.runs}</Num><Num v="strong">{b.wickets}</Num><Num w={46} v="small" c="muted">{b.economy}</Num>
          </View>
        </ToPlayer>
      ))}
    </Card>
  );
}

function Fallen({ rows }: { rows: FallenRow[] }) {
  const { line, head } = useLines();
  if (rows.length === 0) return null;
  return (
    <Card style={{ overflow: "hidden" }}>
      <View style={head}>
        <T v="tiny" c="muted" style={{ flex: 1 }}>Fall of wickets</T>
        <T v="tiny" c="muted">Over</T>
      </View>
      {rows.map((f) => (
        <ToPlayer key={f.score} id={f.id} said={f.spoken}>
          <View style={{ ...line, gap: 10 }}>
            <T v="strong" figures style={{ width: 62 }}>{f.score}</T>
            <T v="label" numberOfLines={2} style={{ flex: 1 }}>{f.name}</T>
            <T v="small" c="muted" figures>{f.over}</T>
          </View>
        </ToPlayer>
      ))}
    </Card>
  );
}

/** Each stand with its runs, as long as they were many, and split between the two. */
function Stands({ rows }: { rows: StandRow[] }) {
  const colors = useColors();
  const { line, head } = useLines();
  const paint = [colors.brand, alpha(colors.brand, 0.45), colors.input];
  if (rows.length === 0) return null;
  return (
    <Card style={{ overflow: "hidden" }}>
      <View style={head}>
        <T v="tiny" c="muted" style={{ flex: 1 }}>Partnerships</T>
        <T v="tiny" c="muted">Runs (balls)</T>
      </View>
      {rows.map((s) => (
        <View key={s.key} accessible accessibilityLabel={s.spoken} style={{ ...line, gap: 10, paddingVertical: 9 }}>
          <T v="small" c="muted" figures style={{ width: 34 }}>{s.wicket}</T>
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
              <T v="small" figures numberOfLines={2} style={{ flex: 1 }}>{s.names}</T>
              <T v="strong" figures>{s.runs}</T>
              <T v="small" c="muted" figures>({s.balls})</T>
            </View>
            <View style={{ flexDirection: "row", gap: 1, height: 5, borderRadius: 3, overflow: "hidden", width: `${Math.max(2, s.length * 100)}%` }}>
              {s.parts.map((runs, i) => runs > 0 && <View key={i} style={{ flex: runs, backgroundColor: paint[i] }} />)}
            </View>
          </View>
        </View>
      ))}
    </Card>
  );
}
