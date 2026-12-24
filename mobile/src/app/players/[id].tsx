import { useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams, type Href } from "expo-router";
import { Ellipsis, Pencil, Share2, UserRound } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Share, useWindowDimensions } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { namedOf } from "@/claims/claims";
import { useKept } from "@/claims/kept";
import { MatchesMissing, OnMyPage, OnTheirPage } from "@/claims/on-pages";
import { useWhoTheyBecame } from "@/data/claims";
import { usePlayerPage, type PlayerPage } from "@/data/player";
import { FollowButton } from "@/follow/follow-button";
import { MyPhoto } from "@/photo/my-photo";
import { Batting, Bowling, Fielding } from "@/players/figure-tabs";
import { careerOf, inAll, inYear, playerTabs, yearsOf, type PlayerTab } from "@/players/figures";
import { Matches } from "@/players/matches";
import { Overview } from "@/players/overview";
import { PlayerSheet, type PlayerView } from "@/players/player-sheet";
import { SeasonPicker } from "@/players/season-picker";
import { playerItem } from "@/search/items";
import { Avatar, Crest } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { EntityHead } from "@/ui/entity";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { TabbedPage } from "@/ui/tabbed-page";
import { useAuth } from "~/lib/auth";
import { formatPlayerRole } from "~/lib/cricket";
import { playerDetailLine, playingRoleLabel } from "~/lib/player-profile";
import { playerPath } from "~/lib/player-ref";

const asItem = (d: PlayerPage) => playerItem(d.user);

export default function Player() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const me = useAuth().user?.id ?? "";
  const { mine } = useKept(me);
  const page = usePlayerPage(id);
  // Whom the page has shown: its address may be their @name.
  const [was, setWas] = useState(id);
  if (page.data && page.data.user.id !== was) setWas(page.data.user.id);
  const gone = page.data === null;
  const became = useWhoTheyBecame(id, gone);
  // Somebody said "That's me": this player is no more, and all of it is on the page of who they are now.
  const now = mine.some((c) => c.player.id === was && c.state === "done") ? me : became.data;
  if (now) return <Redirect href={`/players/${now}` as Href} />;
  return (
    <>
      {/* Its tabs are swiped: an iPhone goes back from its edge only. */}
      <Stack.Screen options={{ fullScreenGestureEnabled: false }} />
      <Detail whole query={gone ? { ...became, data: null } : page} what="player" icon={UserRound} asItem={asItem}>{(d) => <Profile page={d} asked={tab} refresh={page.refetch} />}</Detail>
    </>
  );
}

function Profile({ page, asked, refresh }: { page: PlayerPage; asked?: string; refresh: () => Promise<unknown> }) {
  const { user, teams, records } = page;
  const queries = useQueryClient();
  const mine = useAuth().user?.id === user.id;
  /** Null: all time. It rules every tab. */
  const [year, setYear] = useState<number | null>(null);
  const [picked, setPicked] = useState(asked);
  const [sheet, setSheet] = useState<{ open: boolean; view: PlayerView }>({ open: false, view: { at: "menu" } });
  const onView = (view: PlayerView) => setSheet({ open: true, view });
  const { width, fontScale } = useWindowDimensions();
  // Narrow, or with large text: more of it for the name.
  const photo = width / Math.min(fontScale, 1.4) < 340 ? 72 : 96;
  const teamIds = useMemo(() => new Set(teams.map((t) => t.team.id)), [teams]);
  const years = useMemo(() => yearsOf(records), [records]);
  const all = useMemo(() => careerOf(records), [records]);
  const shown = useMemo(() => (year === null ? records : inYear(records, year)), [records, year]);
  const career = useMemo(() => (year === null ? all : careerOf(shown)), [all, shown, year]);
  const tabs = playerTabs(all, { matches: records.length > 0, teams: teams.length > 0 });
  const tab: PlayerTab = tabs.find((t) => t.value === picked)?.value ?? "overview";
  const share = () => {
    const message = [user.full_name, inAll(all.figures), `${SITE_URL}${playerPath(user)}`].filter(Boolean).join("\n");
    void Share.share({ message }).catch(() => undefined);
  };
  const about = [playingRoleLabel(user.playing_role), playerDetailLine(user as never)].filter(Boolean).join(" · ");
  const figures = { career, year, records, onYear: setYear };
  return (
    <>
      <Stack.Screen options={{ headerRight: () => (
        <>
          {mine ? null : <FollowButton kind="player" id={user.id} name={user.full_name} />}
          <IconButton icon={Share2} label="Share this player" onPress={share} />
          {mine ? null : <IconButton icon={Ellipsis} label="More about this player" onPress={() => onView({ at: "menu" })} />}
        </>
      ) }} />
      <TabbedPage
        tabs={tabs}
        value={tab}
        onChange={setPicked}
        refresh={() => Promise.all([refresh(), ...[["app", "played"], ["my-claims"]].map((queryKey) => queries.invalidateQueries({ queryKey }))])}
        head={
          <EntityHead
            title={user.full_name}
            note={[user.username ? `@${user.username}` : null, about].filter(Boolean).join("\n")}
            lead={mine ? <MyPhoto name={user.full_name} url={user.avatar_url} size={photo} /> : <Avatar name={user.full_name} url={user.avatar_url} size={photo} />}
          >
            {mine ? <Button testID="edit-profile" size="sm" look="soft" icon={Pencil} label="Edit profile" onPress={() => go("/players/edit")} /> : null}
            {years.length > 1 ? <SeasonPicker years={years} value={year} onChange={setYear} /> : null}
          </EntityHead>
        }
      >
        {tab === "matches" ? <Matches key={year} records={shown} teamIds={teamIds} />
          : tab === "batting" ? <><Batting {...figures} />{all.bowled ? null : <Fielding career={career} />}</>
          : tab === "bowling" ? <Bowling {...figures} />
          : tab === "teams" ? <Teams teams={teams} />
          : <>
            {mine ? <OnMyPage uid={user.id} played={records.length > 0} /> : user.is_placeholder ? <OnTheirPage player={namedOf(page, all.figures, records[0]?.match_date ?? null)} teams={teams} /> : null}
            <Overview page={page} records={shown} career={career} teamIds={teamIds} allTime={year === null} mine={mine} />
            {all.batting.length || all.bowled ? null : <Fielding career={career} />}
            {mine ? <MatchesMissing /> : null}
          </>}
      </TabbedPage>
      <PlayerSheet {...sheet} whom={{ id: user.id, name: user.full_name }} onView={onView} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </>
  );
}

const Teams = ({ teams }: Pick<PlayerPage, "teams">) => (
  <List>
    {teams.map(({ team, role_in_team: role, jersey_number: number }) => (
      <Row
        key={team.id}
        title={team.name}
        note={[role && role !== "player" ? formatPlayerRole(role) : null, typeof number === "number" ? `No. ${number}` : null, team.club?.name].filter(Boolean).join(" · ")}
        lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={36} />}
        onPress={() => go(`/teams/${team.id}`)}
      />
    ))}
  </List>
);
