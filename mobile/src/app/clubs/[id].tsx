import { useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Ellipsis, Lock, Shield } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { clubTabs, type ClubTab } from "@/clubs/club";
import { ClubHead } from "@/clubs/club-head";
import { ClubSheet, type ClubView } from "@/clubs/club-sheet";
import { Honours } from "@/clubs/honours";
import { MatchList } from "@/clubs/match-list";
import { Overview } from "@/clubs/overview";
import { Members, Stats, Teams, Tournaments } from "@/clubs/tabs";
import { useClub, useClubViewer, type ClubPage } from "@/data/club";
import { readAgain } from "@/data/match-pages";
import { Invited } from "@/invite/invited";
import { clubItem } from "@/search/items";
import { IconButton } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { go } from "@/ui/go";
import { Screen } from "@/ui/screen";
import { Bone, Empty } from "@/ui/states";
import { TabbedPage } from "@/ui/tabbed-page";
import { useAuth } from "~/lib/auth";
import { invitedEmail } from "~/lib/invited";

const asItem = (d: ClubPage | "private") => (d === "private" ? null : clubItem(d.club));

export default function Club() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  // The tab a link asked for, until another is tapped or asked for.
  const [picked, setPicked] = useState<{ asked?: string; tab: string }>();
  const club = useClub(id);
  // Together with the club, not after it: who looks decides what its head offers.
  useClubViewer(id);
  return (
    <Detail whole query={club} what="club" icon={Shield} asItem={asItem}>
      {(d) => (d === "private" ? <MembersOnly id={id} query={club} /> : <Page d={d} asked={picked && picked.asked === tab ? picked.tab : tab} onTab={(next) => setPicked({ asked: tab, tab: next })} />)}
    </Detail>
  );
}

/** A private club, for who is not in it. Members come here too: they sign in now, or the phone did not know them yet as it asked. */
function MembersOnly({ id, query: { refetch, isFetching } }: { id: string; query: ReturnType<typeof useClub> }) {
  const { user } = useAuth();
  const invited = invitedEmail(useLocalSearchParams<{ invite?: string }>().invite) !== null;
  const viewer = useClubViewer(id);
  useEffect(() => {
    if (viewer) void refetch();
  }, [viewer, refetch]);
  return (
    <Screen refresh={refetch}>
      <Invited to="club" needed={viewer === null} />
      {viewer === undefined || (viewer && isFetching) ? <Bone height={150} />
        : <Empty icon={Lock} title="Only its members can see this club" action={user || invited ? undefined : "Sign in"} onAction={() => go("/sign-in")} />}
    </Screen>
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
        head={<View style={{ gap: 12 }}><Invited to="club" needed={known !== undefined && !known?.isMember && !known?.isAdmin} /><ClubHead club={club} viewer={known} /></View>}
        tabs={tabs}
        value={tab}
        onChange={onTab}
        refresh={() => readAgain(queries, "club", club.id)}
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
