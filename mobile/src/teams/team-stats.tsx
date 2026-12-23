import { ChartNoAxesColumn } from "lucide-react-native";
import { useEffect, useState } from "react";
import { SaidRow } from "@/clubs/said-row";
import { useMatchPages } from "@/data/match-pages";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { teamStatsOf } from "~/lib/team-stats";
import { countedFrom, recordsOf, wonOf } from "./team";

const Figure = ({ children }: { children: string | number }) => <T v="heading" figures>{children}</T>;

/** How it does batting first and chasing, and its best and worst, from the matches read so far. */
export function TeamStats({ id }: { id: string }) {
  const { query: { fetchNextPage, isFetching, isError }, matches, all } = useMatchPages("team", id);
  const [older, setOlder] = useState(false);
  const readOn = older && !all && !isError;
  useEffect(() => {
    if (readOn && !isFetching) void fetchNextPage();
  }, [readOn, isFetching, fetchNextPage]);
  const stats = teamStatsOf(matches, id);
  const records = recordsOf(stats);
  if (!stats.matches) return <Empty icon={ChartNoAxesColumn} title="No figures yet" note="They come with the first finished match." />;
  return (
    <>
      <List>
        <Row title="Won batting first" end={<Figure>{wonOf(stats.battingFirst)}</Figure>} />
        <Row title="Won chasing" end={<Figure>{wonOf(stats.chasing)}</Figure>} />
        {stats.average === null ? null : <Row title="Average total" end={<Figure>{stats.average}</Figure>} />}
      </List>
      {records.length > 0 && (
        <>
          <SectionTitle title="Records" />
          <List>{records.map((r) => <SaidRow key={r.title} said={`${r.title}: ${r.figure}, ${r.note}`} title={r.title} note={r.note} end={<Figure>{r.figure}</Figure>} onPress={() => go(`/matches/${r.matchId}`)} />)}</List>
        </>
      )}
      <T v="small" c="muted" center>{countedFrom(stats.matches, all)}</T>
      {all ? null : <Button testID="count-older" wide look="soft" label={older && isError ? "Try again" : "Count the older ones too"} busy={readOn} onPress={() => { setOlder(true); if (isError) void fetchNextPage(); }} />}
    </>
  );
}
