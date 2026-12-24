import { Stack, useLocalSearchParams } from "expo-router";
import { ChartColumn, FileText } from "lucide-react-native";
import { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLeaders, useTeamsOfPlayers, type LeadersPage, type Scope } from "@/data/leaders";
import { clubFiles } from "@/files/app-files";
import { FileList } from "@/files/file-list";
import { PlayerLine } from "@/leaders/player-line";
import { answered, QUESTIONS, rankingOf, readRow, TABLE, type By, type Ranked } from "@/leaders/rankings";
import { IconButton } from "@/ui/button";
import { Card, Divider } from "@/ui/card";
import { Detail } from "@/ui/detail";
import { SearchField } from "@/ui/field";
import { usePull } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { Empty } from "@/ui/states";
import { Swipe } from "@/ui/swipe";
import { Tabs } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { textHas } from "~/lib/utils";

/** Everybody in one ranking of a club or tournament; the row of chips changes the question, and so does a finger along the list. */
export default function LeadersScreen() {
  const { scope, id, by } = useLocalSearchParams<{ scope: Scope; id: string; by?: string }>();
  const found = useLeaders(scope, id);
  return (
    <Detail whole query={found} what={scope === "club" ? "club" : "tournament"} icon={ChartColumn}>
      {(d) => <Lists {...d} scope={scope} id={id} asked={by} refresh={found.refetch} />}
    </Detail>
  );
}

/** Fewer than this are seen at a glance. */
const SEARCH_FROM = 12;

function Lists({ name, board, scope, id, asked, refresh }: LeadersPage & { scope: Scope; id: string; asked?: string; refresh: () => Promise<unknown> }) {
  const colors = useColors();
  const { user } = useAuth();
  const [picked, setPicked] = useState<By | null>(null);
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState(false);
  const all = useMemo(() => answered(board), [board]);
  const by = all.find((q) => q === (picked ?? asked)) ?? all[0];
  if (!by) return <Empty icon={ChartColumn} title="No figures yet" note={`Runs, wickets and records come with the first match of ${name}.`} />;
  const { title, tab } = QUESTIONS[by];
  const tabs = all.map((q) => ({ value: q, label: QUESTIONS[q].chip }));
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen
        options={{
          title,
          headerRight: scope === "club" ? () => <IconButton icon={FileText} label="These figures as a file" onPress={() => setFiles(true)} /> : undefined,
        }}
      />
      <View style={{ paddingVertical: 6 }}>
        <Tabs items={tabs} value={by} onChange={setPicked} />
      </View>
      <Swipe items={tabs} value={by} onChange={setPicked} style={{ flex: 1, minHeight: 0 }}>
        {/* Anew for each question: from its top, and with who is in sight counted again. */}
        <Everybody key={`${by} ${user?.id}`} scope={scope} id={id} name={name} by={by} board={board} me={user?.id} query={query} onQuery={board.mvp.length >= SEARCH_FROM ? setQuery : undefined} refresh={refresh} />
      </Swipe>
      <Sheet open={files} onClose={() => setFiles(false)} title={`${TABLE[tab]} as a file`} note={name}>
        {clubFiles({ id, name }, tab).map((file) => <FileList key={file.kind} file={file} onDone={() => setFiles(false)} />)}
      </Sheet>
    </View>
  );
}

const HALF = { itemVisiblePercentThreshold: 50 };

interface EverybodyProps extends Pick<LeadersPage, "name" | "board"> {
  scope: Scope;
  id: string;
  by: By;
  me?: string;
  query: string;
  onQuery?: (query: string) => void;
  refresh: () => Promise<unknown>;
}

function Everybody({ scope, id, name, by, board, me, query, onQuery, refresh }: EverybodyProps) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const { data: teams } = useTeamsOfPlayers(scope, id);
  const { from, rows, below, belowTitle } = useMemo(() => rankingOf(board, by), [board, by]);
  const q = query.trim().toLowerCase();
  const { shown, placed } = useMemo(() => {
    const has = (r: Ranked) => !q || textHas(r.name, q);
    const ranked = rows.filter(has);
    return { shown: [...ranked, ...below.filter(has)], placed: ranked.length };
  }, [rows, below, q]);
  const at = me ? shown.findIndex((r) => r.userId === me) : -1;
  const mine = shown[at];
  // Their own row is further down than what is on screen: held at the bottom until it is reached.
  const [ahead, setAhead] = useState(false);
  const seen = ({ viewableItems }: { viewableItems: { index?: number }[] }) => setAhead(at > (viewableItems.at(-1)?.index ?? at));
  const line = (r: Ranked) => <PlayerLine {...r} team={teams?.[r.userId]} mine={r.userId === me} label={readRow(r, teams?.[r.userId], r.userId === me)} />;
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={shown}
        keyExtractor={(r) => r.userId}
        initialNumToRender={12}
        refreshControl={usePull(refresh)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        viewabilityConfig={HALF}
        onViewableItemsChanged={seen}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: inset.bottom + (mine ? 96 : 32), width: "100%", maxWidth: 720, alignSelf: "center" }}
        ListHeaderComponent={
          <View style={{ gap: 8, paddingBottom: 8 }}>
            {onQuery ? <SearchField value={query} onChange={onQuery} placeholder="Player" /> : null}
            <T v="small" c="muted" numberOfLines={1}>{[name, from].filter(Boolean).join(" · ")}</T>
          </View>
        }
        ListEmptyComponent={<Empty icon={ChartColumn} title={`Nothing found for "${query.trim()}"`} />}
        renderItem={({ item, index }) => {
          // One card from end to end, and a second for those not placed.
          const first = index === 0 || index === placed;
          const last = index === placed - 1 || index === shown.length - 1;
          return (
            <>
              {index === placed ? <T v="label" c="muted" accessibilityRole="header" style={{ paddingTop: placed ? 18 : 0, paddingBottom: 8 }}>{belowTitle}</T> : null}
              <View style={{ overflow: "hidden", backgroundColor: colors.card, borderTopLeftRadius: first ? radius.lg : 0, borderTopRightRadius: first ? radius.lg : 0, borderBottomLeftRadius: last ? radius.lg : 0, borderBottomRightRadius: last ? radius.lg : 0 }}>
                {first ? null : <Divider inset={14} />}
                {line(item)}
              </View>
            </>
          );
        }}
      />
      {mine && ahead && !q ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: inset.bottom + 12, paddingHorizontal: 16, alignItems: "center" }}>
          <Card style={{ width: "100%", maxWidth: 688, overflow: "hidden" }}>{line(mine)}</Card>
        </View>
      ) : null}
    </View>
  );
}
