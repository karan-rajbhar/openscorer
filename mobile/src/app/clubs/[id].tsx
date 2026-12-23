import { useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Ellipsis, Shield } from "lucide-react-native";
import { useState } from "react";
import { clubTabs, type ClubTab } from "@/clubs/club";
import { ClubHead } from "@/clubs/club-head";
import { ClubSheet, type ClubView } from "@/clubs/club-sheet";
import { Honours } from "@/clubs/honours";
import { MatchList } from "@/clubs/match-list";
import { Overview } from "@/clubs/overview";
import { Members, Stats, Teams, Tournaments } from "@/clubs/tabs";
import { useClub, useClubViewer, type ClubPage } from "@/data/club";
import { IconButton } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { go } from "@/ui/go";
import { TabbedPage } from "@/ui/tabbed-page";

export default function Club() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  // The tab a link asked for, until another is tapped or asked for.
  const [picked, setPicked] = useState<{ asked?: string; tab: string }>();
  // Together with the club, not after it: who looks decides what its head offers.
  useClubViewer(id);
  return (
    <Detail whole query={useClub(id)} what="club" icon={Shield}>
      {(d) => <Page d={d} asked={picked && picked.asked === tab ? picked.tab : tab} onTab={(next) => setPicked({ asked: tab, tab: next })} />}
    </Detail>
  );
}

function Page({ d, asked, onTab }: { d: ClubPage; asked?: string; onTab: (tab: ClubTab) => void }) {
  const { club } = d;
  const queries = useQueryClient();
  const known = useClubViewer(club.id);
  const viewer = known ?? null;
  const [sheet, setSheet] = useState<{ open: boolean; view: ClubView }>({ open: false, view: { at: "menu" } });
  const onView = (view: ClubView) => setSheet({ open: true, view });
  const onClose = () => setSheet((s) => ({ ...s, open: false }));
  // "All stats", tapped far down the overview: the page anew, so that the tab is read from its start.
  const [turn, setTurn] = useState(0);
  const jump = (next: ClubTab) => { onTab(next); setTurn(turn + 1); };
  const tabs = clubTabs({ matches: d.matches, played: d.live.length + d.last.length > 0, teams: d.teams.length, tournaments: d.tournaments.length, honours: d.honours.length }, Boolean(viewer?.isAdmin));
  const tab = tabs.find((t) => t.value === asked)?.value ?? "overview";
  const parts = { d, viewer, onView };
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <IconButton icon={Ellipsis} label="More for this club" onPress={() => onView({ at: "menu" })} /> }} />
      <TabbedPage
        key={turn}
        head={<ClubHead club={club} viewer={known} />}
        tabs={tabs}
        value={tab}
        onChange={onTab}
        // All that was asked about this club, who leads in it too.
        refresh={() => queries.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] === "app" && queryKey.includes(club.id) })}
      >
        {tab === "matches" ? <MatchList of="club" id={club.id} seasons={d.seasons} onNew={viewer?.isAdmin ? () => go(`/matches/create?clubId=${club.id}`) : undefined} />
          : tab === "teams" ? <Teams {...parts} />
          : tab === "stats" ? <Stats {...parts} />
          : tab === "tournaments" ? <Tournaments {...parts} />
          : tab === "members" ? <Members {...parts} />
          : tab === "hall-of-fame" ? <Honours {...parts} />
          : <Overview {...parts} onTab={jump} />}
      </TabbedPage>
      <ClubSheet {...parts} {...sheet} onClose={onClose} />
    </>
  );
}
