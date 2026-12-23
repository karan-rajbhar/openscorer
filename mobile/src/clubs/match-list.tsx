import { CalendarPlus, Plus } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import type { ClubSeason } from "@/data/club";
import { useMatchPages } from "@/data/match-pages";
import { MatchCard } from "@/matches/match-card";
import { MatchRows } from "@/matches/match-rows";
import { Button } from "@/ui/button";
import { SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { clubSeasonOf } from "~/lib/club-seasons";
import { seasonChoices } from "./club";
import { inChunks, inParts } from "./match-parts";
import { SeasonPick } from "./season-pick";

/** Next ones in sight before the results; a season's whole fixture list would push those far down. */
const COMING_SHOWN = 5;

interface MatchListProps {
  of: "club" | "team";
  id: string;
  seasons?: readonly ClubSeason[];
  /** For who may arrange one. */
  onNew?: () => void;
}

/** All matches of a club or a team: on now, coming up, and the results as far back as one asks for. */
export function MatchList({ of, id, seasons = [], onNew }: MatchListProps) {
  const { query, matches, all } = useMatchPages(of, id);
  const [season, setSeason] = useState("");
  const [everyFixture, setEveryFixture] = useState(false);
  const choices = useMemo(() => seasonChoices(seasons, matches.map((m) => ({ season_id: m.season_id, date: m.scheduled_at }))), [matches, seasons]);
  const shown = season ? matches.filter((m) => clubSeasonOf({ season_id: m.season_id, date: m.scheduled_at }, seasons) === season) : matches;
  const { live, coming, over } = inParts(shown);

  // An old season: read on until something of it is there.
  const { fetchNextPage, isFetching, isError } = query;
  const seeking = season !== "" && shown.length === 0 && !all && !isError;
  useEffect(() => {
    if (seeking && !isFetching) void fetchNextPage();
  }, [seeking, isFetching, fetchNextPage]);

  if (!query.data) {
    return loadState(query) === "loading"
      ? <Bone height={280} round={radius.lg} />
      : <CouldNotLoad what="the matches" error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (!matches.length) {
    return <Empty icon={CalendarPlus} title="No matches yet" note="Fixtures and results will be here." action={onNew && "New match"} onAction={onNew} />;
  }
  const more = coming.length > COMING_SHOWN && !everyFixture;
  return (
    <>
      {onNew || choices.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <SeasonPick seasons={choices} value={season} onChange={setSeason} />
          {onNew ? <Button testID="new-match" size="sm" look="soft" icon={Plus} label="New match" onPress={onNew} /> : null}
        </View>
      ) : null}
      {live.map((m) => <MatchCard key={m.id} match={m} />)}
      {coming.length > 0 && (
        <>
          <SectionTitle title="Coming up" action={more ? `All ${coming.length}` : undefined} onAction={() => setEveryFixture(true)} />
          {inChunks(more ? coming.slice(0, COMING_SHOWN) : coming).map((some) => <MatchRows key={some[0]!.id} matches={some} />)}
        </>
      )}
      {over.length > 0 && (
        <>
          <SectionTitle title="Results" />
          {inChunks(over).map((some) => <MatchRows key={some[0]!.id} matches={some} />)}
        </>
      )}
      {seeking ? <Bone height={280} round={radius.lg} />
        : isError ? <Button wide look="soft" label="Try again" onPress={() => void fetchNextPage()} />
        : !all ? <Button testID="older-matches" wide look="soft" label="Show older matches" busy={query.isFetchingNextPage} onPress={() => void fetchNextPage()} />
        : shown.length === 0 ? <T c="muted" center>No matches in this season.</T> : null}
    </>
  );
}
