import { useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Ellipsis, UsersRound } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { noteRuns } from "@/claims/kept";
import { MatchList } from "@/clubs/match-list";
import { useToAnswer } from "@/data/claims";
import { readAgain, useMatchPages } from "@/data/match-pages";
import { useTeam, useTeamViewer, VISITOR, type TeamPage } from "@/data/team";
import { FollowButton } from "@/follow/follow-button";
import { Invited } from "@/invite/invited";
import { teamItem } from "@/search/items";
import { Squad } from "@/teams/squad";
import { openTab, teamTabs, type TeamTab } from "@/teams/team";
import { TeamHead } from "@/teams/team-head";
import { TeamRecord } from "@/teams/team-record";
import { TeamSheet, type TeamView } from "@/teams/team-sheet";
import { TeamStats } from "@/teams/team-stats";
import { IconButton } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { TabbedPage } from "@/ui/tabbed-page";
import { useAuth } from "~/lib/auth";

const asItem = (d: TeamPage) => teamItem(d.team);

export default function Team() {
  /** `me`: by the link sent to the team's group. `yes`: by a player's reminder. */
  const { id, tab, me, yes } = useLocalSearchParams<{ id: string; tab?: string; me?: string; yes?: string }>();
  // The tab a link asked for, until another is tapped or asked for.
  const [picked, setPicked] = useState<{ asked?: string; tab: string }>();
  // Together with the team, not after it: a manager without players is led to the squad.
  useTeamViewer(id);
  return (
    <Detail whole query={useTeam(id)} what="team" icon={UsersRound} asItem={asItem}>
      {(d) => <Page d={d} byGroupLink={Boolean(me)} byReminder={Boolean(yes)} asked={picked && picked.asked === tab ? picked.tab : tab} onTab={(next) => setPicked({ asked: tab, tab: next })} />}
    </Detail>
  );
}

function Page({ d, byGroupLink, byReminder, asked, onTab }: { d: TeamPage; byGroupLink: boolean; byReminder: boolean; asked?: string; onTab: (tab: TeamTab) => void }) {
  const { team, squad } = d;
  const queries = useQueryClient();
  const uid = useAuth().user?.id;
  const known = useTeamViewer(team.id);
  const viewer = known ?? VISITOR;
  const inIt = viewer.manages || squad.some((p) => p.user_id === uid);
  useEffect(() => { if (uid && viewer.manages) noteRuns(uid); }, [uid, viewer.manages]);
  const asks = useToAnswer(viewer.manages, team.id).data ?? [];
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
        head={<View style={{ gap: 12 }}><Invited to="team" needed={known !== undefined && !inIt} /><TeamHead team={team} /></View>}
        tabs={tabs}
        value={tab}
        onChange={onTab}
        refresh={() => Promise.all([readAgain(queries, "team", team.id), queries.invalidateQueries({ queryKey: ["my-claims"] })])}
      >
        {tab === "squad" ? <Squad {...parts} asks={asks} byGroupLink={byGroupLink} byReminder={byReminder} />
          : tab === "stats" ? <TeamStats id={team.id} />
          : <><TeamRecord id={team.id} matches={matches} all={all} /><MatchList of="team" id={team.id} /></>}
      </TabbedPage>
      <TeamSheet {...parts} {...sheet} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </>
  );
}
