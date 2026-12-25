import { useState } from "react";
import { View } from "react-native";
import { Card } from "@/ui/card";
import { Num } from "@/ui/num";
import { T } from "@/ui/text";
import { alpha, useColors } from "@/ui/theme";
import { inningsChoices } from "~/lib/ball-feed";
import { allInnings, openInnings, type ReportInnings } from "~/lib/match-report";
import type { Match } from "~/lib/match-types";
import { fallenOf, standsOf, type FallenRow, type StandRow } from "./innings-card";
import { Batters, Bowlers, InningsHead, ToPlayer, useLines } from "./innings-table";
import { InningsTabs } from "./innings-tabs";
import { isLive } from "./match-words";
import { BowlerLine } from "./bowler-line";
import { marked, waitingOf } from "./scorecard-rows";

/** One innings at a time, as on paper: batting, bowling, wickets, and who batted together. `picked`: the one asked for. */
export function Scorecard({ match, picked, onPick }: { match: Match; picked: string | null; onPick: (id: string) => void }) {
  const all = allInnings(match);
  const [watched] = useState(isLive(match));
  const shown = all.find((i) => i.id === picked) ?? openInnings(match, watched);
  const stored = match.innings?.find((i) => i.id === shown?.id);
  if (!shown || !stored) return <T c="muted" center>No innings yet.</T>;
  const [batting, bowling] = stored.team_id === match.team2_id ? [match.team2, match.team1] : [match.team1, match.team2];
  const note = [all.length > 2 && shown.heading, shown.target && `Target ${shown.target}`].filter(Boolean).join(" · ");
  return (
    <>
      <InningsTabs items={inningsChoices(match)} value={shown.id} onChange={onPick} />
      <Card style={{ overflow: "hidden" }}>
        <InningsHead team={batting} inn={shown} note={note} />
        <Batters rows={marked(shown.batters, batting)} />
        <Rest inn={shown} waiting={waitingOf(shown, batting)} />
      </Card>
      {shown.bowlers.length > 0 && <Card style={{ overflow: "hidden" }}><Bowlers rows={marked(shown.bowlers, bowling)} more={(b) => <BowlerLine match={match} inn={stored} bowler={b} />} /></Card>}
      <Fallen rows={fallenOf(match, stored)} />
      <Stands rows={standsOf(match, stored)} />
    </>
  );
}

/** Extras, and who did not bat, or not yet. */
function Rest({ inn, waiting }: { inn: ReportInnings; waiting: string[] }) {
  const { line } = useLines();
  return (
    <>
      {inn.batters.length > 0 && (
        <View style={line}>
          <T v="label" style={{ flex: 1 }}>Extras</T>
          <T v="small" c="muted">{inn.extras.detail}</T>
          <Num v="strong">{inn.extras.total}</Num>
        </View>
      )}
      {waiting.length > 0 && !inn.forfeited && (
        <View style={{ ...line, paddingVertical: 10 }}>
          <T v="small" c="muted" style={{ flex: 1 }}>{inn.inProgress ? "Yet to bat" : "Did not bat"}: {waiting.join(", ")}</T>
        </View>
      )}
    </>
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
