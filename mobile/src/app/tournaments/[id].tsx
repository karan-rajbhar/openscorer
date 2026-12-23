import { useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Ellipsis, Shield, Trophy } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { leadersKey } from "@/data/leaders";
import { useTournamentPage, useTournamentViewer, type TournamentPage } from "@/data/tournament";
import { FollowButton } from "@/follow/follow-button";
import { Leaders } from "@/leaders/leaders";
import { Auction } from "@/tournaments/auction";
import { Matches } from "@/tournaments/matches";
import { Overview } from "@/tournaments/overview";
import { factsOf, statusOf, tabFrom, tabsOf, type TournamentTab } from "@/tournaments/page";
import { TournamentSheet, type SheetView } from "@/tournaments/sheet";
import { TableTab } from "@/tournaments/table-tab";
import { Teams } from "@/tournaments/teams";
import { IconButton } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { Detail } from "@/ui/detail";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { TabbedPage } from "@/ui/tabbed-page";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";

export default function Tournament() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const query = useTournamentPage(id);
  return <Detail whole query={query} what="tournament" icon={Trophy}>{(d) => <Page key={d.tournament.id} d={d} asked={tab} refetch={query.refetch} />}</Detail>;
}

function Page({ d, asked, refetch }: { d: TournamentPage; asked?: string; refetch: () => Promise<unknown> }) {
  const { id, name } = d.tournament;
  const queries = useQueryClient();
  const viewer = useTournamentViewer(id);
  const [picked, setPicked] = useState<{ asked?: string; tab: TournamentTab }>();
  const [sheet, setSheet] = useState<{ open: boolean; view: SheetView }>({ open: false, view: "menu" });
  const tabs = tabsOf(d, viewer.organiser);
  // The tab the link asked for, until another is tapped or asked for. It may be there only once the server has said who is looking.
  const wanted = picked && picked.asked === asked ? picked.tab : tabFrom(asked);
  const tab = tabs.some((x) => x.value === wanted) ? wanted : "overview";
  const openTab = (next: TournamentTab) => setPicked({ asked, tab: next });
  const openSheet = (view: SheetView) => setSheet({ open: true, view });
  const refresh = () => Promise.all([refetch(), ...[leadersKey("tournament", id), ["app", "tournament-viewer", id]].map((queryKey) => queries.invalidateQueries({ queryKey }))]);
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <><FollowButton kind="tournament" id={id} name={name} /><IconButton icon={Ellipsis} label="More for this tournament" onPress={() => openSheet("menu")} /></> }} />
      <TabbedPage head={<Head d={d} />} tabs={tabs} value={tab} onChange={openTab} refresh={refresh}>
        {tab === "matches" ? <Matches d={d} organiser={viewer.organiser} onView={openSheet} />
          : tab === "table" ? <TableTab d={d} onView={openSheet} />
          : tab === "stats" ? <Leaders scope="tournament" id={id} name={name} />
          : tab === "teams" ? <Teams d={d} viewer={viewer} onView={openSheet} />
          : tab === "auction" ? <Auction d={d} organiser={viewer.organiser} />
          : <Overview d={d} viewer={viewer} tabs={tabs} onTab={openTab} onView={openSheet} />}
      </TabbedPage>
      <TournamentSheet {...sheet} onView={openSheet} onClose={() => setSheet((s) => ({ ...s, open: false }))} d={d} viewer={viewer} />
    </>
  );
}

function Head({ d }: { d: TournamentPage }) {
  const colors = useColors();
  const { tournament: t } = d;
  const status = statusOf(d);
  return (
    <View style={{ gap: 4 }}>
      <T v="title" accessibilityRole="header" numberOfLines={3}>{t.name}</T>
      <T v="small" c="muted">{factsOf(t)}</T>
      {status || t.club ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12 }}>
          {status ? <View><Chip {...status} /></View> : null}
          {t.club ? (
            <Press onPress={() => go(`/clubs/${t.club!.id}`)} hitSlop={4} accessibilityLabel={`Club: ${t.club.name}`} style={{ flexShrink: 1, borderRadius: radius.sm }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40 }}>
                <Shield size={16} color={colors.link} />
                <T v="label" c="link" numberOfLines={1} style={{ flexShrink: 1 }}>{t.club.name}</T>
              </View>
            </Press>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
