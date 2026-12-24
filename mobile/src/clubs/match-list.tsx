import { CalendarPlus, Plus } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import type { ClubSeason } from "@/data/club";
import { nextPart } from "@/data/list-query";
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
import type { Match } from "~/lib/match-types";
import { seasonChoices } from "./club";
import { inChunks, inParts, isBefore } from "./match-parts";
import { SeasonPick } from "./season-pick";

/** Fixtures in sight before the results; a season's whole list would push those far down. */
const SHOWN = 5;

function Fixtures({ title, matches }: { title: string; matches: Match[] }) {
  const [every, setEvery] = useState(false);
  if (!matches.length) return null;
  const more = matches.length > SHOWN && !every;
  return (
    <>
      <SectionTitle title={title} action={more ? `All ${matches.length}` : undefined} onAction={() => setEvery(true)} />
      {inChunks(more ? matches.slice(0, SHOWN) : matches).map((some) => <MatchRows key={some[0]!.id} matches={some} />)}
    </>
  );
}

interface MatchListProps {
  of: "club" | "team";
  id: string;
  seasons?: readonly ClubSeason[];
  /** For who may arrange one. */
  onNew?: () => void;
}

/** All matches of a club or a team: on now, coming up, planned but never started, and the results as far back as one asks for. */
export function MatchList({ of, id, seasons = [], onNew }: MatchListProps) {
  const { query, matches, all } = useMatchPages(of, id);
  const [season, setSeason] = useState("");
  const choices = useMemo(() => seasonChoices(seasons, matches.map((m) => ({ season_id: m.season_id, date: m.scheduled_at }))), [matches, seasons]);
  const shown = season ? matches.filter((m) => clubSeasonOf({ season_id: m.season_id, date: m.scheduled_at }, seasons) === season) : matches;
  const { live, coming, late, over } = inParts(shown);

  // An old season: read on until something of it is there, or could no longer be.
  const { fetchNextPage, isFetching, isError } = query;
  const end = all || isBefore(matches.at(-1), seasons.find((s) => s.id === season));
  const seeking = season !== "" && shown.length === 0 && !end && !isError;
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
  return (
    <>
      {onNew || choices.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <SeasonPick seasons={choices} value={season} onChange={setSeason} />
          {onNew ? <Button testID="new-match" size="sm" look="soft" icon={Plus} label="New match" onPress={onNew} /> : null}
        </View>
      ) : null}
      {live.map((m) => <MatchCard key={m.id} match={m} />)}
      <Fixtures title="Coming up" matches={coming} />
      <Fixtures title="Not started" matches={late} />
      {over.length > 0 && (
        <>
          <SectionTitle title="Results" />
          {inChunks(over).map((some) => <MatchRows key={some[0]!.id} matches={some} />)}
        </>
      )}
      {seeking ? <Bone height={280} round={radius.lg} />
        : isError ? <Button wide look="soft" label="Try again" onPress={() => void nextPart(query)} />
        : !end ? <Button testID="older-matches" wide look="soft" label="Show older matches" busy={query.isFetchingNextPage} onPress={() => void nextPart(query)} />
        : shown.length === 0 ? <T c="muted" center>No matches in this season.</T> : null}
    </>
  );
}
