import { ChartColumn, ChevronRight } from "lucide-react-native";
import { useMemo } from "react";
import { View } from "react-native";
import { useLeaders, useTeamsOfPlayers, type Scope } from "@/data/leaders";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { List, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Num } from "@/ui/num";
import { Press } from "@/ui/press";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, TOUCH, useColors } from "@/ui/theme";
import { Face, PlayerLine } from "./player-line";
import { answered, CARDS, QUESTIONS, rankingOf, type By, type PlaysFor, type Ranking } from "./rankings";

export interface LeadersOf {
  scope: Scope;
  id: string;
  name: string;
}

const openList = ({ scope, id }: LeadersOf, by: By) => go(`/leaders/${scope}/${id}?by=${by}`);

/** The Stats tab of a club or tournament: who leads in what. */
export function Leaders(of: LeadersOf) {
  const found = useLeaders(of.scope, of.id);
  const { data: teams } = useTeamsOfPlayers(of.scope, of.id);
  const board = found.data?.board;
  const { cards, more } = useMemo(() => {
    const all = board ? answered(board) : [];
    return {
      cards: all.filter((by) => CARDS.includes(by)).map((by) => ({ by, ranking: rankingOf(board!, by) })),
      more: all.filter((by) => !CARDS.includes(by)),
    };
  }, [board]);
  if (!board) {
    return loadState(found) === "loading" ? <><Bone height={190} round={radius.lg} /><Bone height={190} round={radius.lg} /><Bone height={190} round={radius.lg} /></>
      : <CouldNotLoad what="stats" error={found.error} onRetry={() => void found.refetch()} />;
  }
  if (!cards.length) return <Empty icon={ChartColumn} title="No figures yet" note={`Runs, wickets and records come with the first match of ${of.name}.`} />;
  return (
    <>
      {cards.map(({ by, ranking }) => <LeaderCard key={by} ranking={ranking} teams={teams} onPress={() => openList(of, by)} />)}
      {more.length > 0 && (
        <>
          <SectionTitle title="More" />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {more.map((by) => <Pill key={by} by={by} onPress={() => openList(of, by)} />)}
          </View>
        </>
      )}
    </>
  );
}

function Pill({ by, onPress }: { by: By; onPress: () => void }) {
  const colors = useColors();
  const { title, chip } = QUESTIONS[by];
  return (
    <Press onPress={onPress} accessibilityLabel={title} style={{ minHeight: TOUCH, justifyContent: "center", paddingHorizontal: 16, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
      <T v="label">{chip}</T>
    </Press>
  );
}

/** One question and its first three; all of it opens the full list. */
function LeaderCard({ ranking, teams, onPress }: { ranking: Ranking; teams?: Record<string, PlaysFor>; onPress: () => void }) {
  const colors = useColors();
  const { title, from } = ranking;
  const [top, ...next] = ranking.rows.slice(0, 3);
  if (!top) return null;
  return (
    <Card onPress={onPress} label={`${title}${from ? `, ${from}` : ""}: ${[top, ...next].map((r) => `${r.name} ${r.figure}`).join(", ")}`} style={{ padding: 16, gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T v="small" c="muted" numberOfLines={1} style={{ flex: 1 }}>{[title, from].filter(Boolean).join(", ")}</T>
        <ChevronRight size={18} color={colors.mutedText} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Face name={top.name} url={top.avatar} team={teams?.[top.userId]} size={48} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="heading" numberOfLines={2}>{top.name}</T>
          <T v="small" c="muted" numberOfLines={1}>{teams?.[top.userId]?.name ?? top.note}</T>
        </View>
        {/* "145.45" leaves a long name its room on a narrow phone. */}
        <T v="title" figures numberOfLines={1} maxFontSizeMultiplier={1.12} style={top.figure.length > 4 && { fontSize: 24 }}>{top.figure}</T>
      </View>
      {next.length > 0 && (
        <View style={{ gap: 8 }}>
          {next.map((r) => (
            <View key={r.userId} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Num w={16} v="small" c="muted" style={{ textAlign: "left" }}>{r.rank}</Num>
              <Face name={r.name} url={r.avatar} size={26} />
              <T v="label" numberOfLines={1} style={{ flex: 1 }}>{r.name}</T>
              <T v="strong" figures>{r.figure}</T>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const BRIEF = ["runs", "wickets", "valuable"] as const satisfies readonly By[];

/**
 * For an Overview: the best with the bat, with the ball, and in all. Nothing
 * until somebody has played. `played`: the page knows that somebody has, so
 * their place is kept while the figures load.
 */
export function LeadersBrief({ onMore, played = false, ...of }: LeadersOf & { onMore: () => void; played?: boolean }) {
  const found = useLeaders(of.scope, of.id);
  const board = found.data?.board;
  const best = useMemo(() => (board ? BRIEF.flatMap((by) => {
    const { title, rows: [top] } = rankingOf(board, by);
    return top ? [{ ...top, title }] : [];
  }) : []), [board]);
  if (!best.length && !(played && loadState(found) === "loading")) return null;
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title="Who leads" action="All stats" onAction={onMore} />
      {best.length ? (
        <List>
          {best.map((r) => <PlayerLine key={r.title} userId={r.userId} name={r.name} avatar={r.avatar} note={r.title} figure={r.figure} label={`${r.title}: ${r.name}, ${r.figure}`} />)}
        </List>
      ) : <Bone height={170} round={radius.lg} />}
    </View>
  );
}
