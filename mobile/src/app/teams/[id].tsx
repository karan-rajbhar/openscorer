import { useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Ellipsis, UsersRound } from "lucide-react-native";
import { useState } from "react";
import { MatchList } from "@/clubs/match-list";
import { useMatchPages } from "@/data/match-pages";
import { useTeam, useTeamViewer, VISITOR, type TeamPage } from "@/data/team";
import { FollowButton } from "@/follow/follow-button";
import { Squad } from "@/teams/squad";
import { openTab, teamTabs, type TeamTab } from "@/teams/team";
import { TeamHead } from "@/teams/team-head";
import { TeamRecord } from "@/teams/team-record";
import { TeamSheet, type TeamView } from "@/teams/team-sheet";
import { TeamStats } from "@/teams/team-stats";
import { IconButton } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { TabbedPage } from "@/ui/tabbed-page";

export default function Team() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  // The tab a link asked for, until another is tapped or asked for.
  const [picked, setPicked] = useState<{ asked?: string; tab: string }>();
  // Together with the team, not after it: a manager without players is led to the squad.
  useTeamViewer(id);
  return (
    <Detail whole query={useTeam(id)} what="team" icon={UsersRound}>
      {(d) => <Page d={d} asked={picked && picked.asked === tab ? picked.tab : tab} onTab={(next) => setPicked({ asked: tab, tab: next })} />}
    </Detail>
  );
}

function Page({ d, asked, onTab }: { d: TeamPage; asked?: string; onTab: (tab: TeamTab) => void }) {
  const { team, squad } = d;
  const queries = useQueryClient();
  const viewer = useTeamViewer(team.id) ?? VISITOR;
  const { matches, all } = useMatchPages("team", team.id);
  const [sheet, setSheet] = useState<{ open: boolean; view: TeamView }>({ open: false, view: { at: "menu" } });
  const onView = (view: TeamView) => setSheet({ open: true, view });
  const tabs = teamTabs(matches.some((m) => m.status === "completed"));
  // Who begins with an empty squad stays with it while they fill it.
  const [filling] = useState(!squad.length);
  const tab = openTab(asked, tabs, viewer.manages && filling);
  const parts = { d, viewer, onView };
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <><FollowButton kind="team" id={team.id} name={team.name} /><IconButton icon={Ellipsis} label="More for this team" onPress={() => onView({ at: "menu" })} /></> }} />
      <TabbedPage
        head={<TeamHead team={team} />}
        tabs={tabs}
        value={tab}
        onChange={onTab}
        refresh={() => queries.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] === "app" && queryKey.includes(team.id) })}
      >
        {tab === "squad" ? <Squad {...parts} />
          : tab === "stats" ? <TeamStats id={team.id} />
          : <><TeamRecord id={team.id} matches={matches} all={all} /><MatchList of="team" id={team.id} /></>}
      </TabbedPage>
      <TeamSheet {...parts} {...sheet} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </>
  );
}
