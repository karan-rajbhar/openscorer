import { CalendarPlus, CircleCheckBig, Gavel, Swords, Trophy, UserPlus, Users, type LucideIcon } from "lucide-react-native";
import type { TournamentPage } from "@/data/tournament";
import { LeadersBrief } from "@/leaders/leaders";
import { isOverdue } from "@/matches/list-parts";
import { MatchRows } from "@/matches/match-rows";
import { Crest } from "@/ui/avatar";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { isTournamentOver } from "~/app/tournaments/rules";
import type { TournamentViewer } from "~/app/tournaments/viewer";
import { useAuth } from "~/lib/auth";
import { fitsStatus, matchGroupsOf } from "~/lib/match-groups";
import { LiveNow } from "./matches";
import { askedBy, teamsIn, todosOf, winnerOf, type Todo, type TournamentTab } from "./page";
import { PointsTable } from "./points-table";
import { stageOf } from "./rounds";
import type { SheetView } from "./sheet";
import { NO_GROUP, tablesOf } from "./table";
import { OwnRequests } from "./teams";

const TODO: Record<Todo["key"], { icon: LucideIcon; tab?: TournamentTab; view?: SheetView }> = {
  requests: { icon: UserPlus, tab: "teams" },
  teams: { icon: Users, view: "add" },
  fixtures: { icon: CalendarPlus, view: "fixtures" },
  round: { icon: Swords, view: "round" },
  close: { icon: CircleCheckBig, view: "close" },
};

interface OverviewOf {
  d: TournamentPage;
  viewer: TournamentViewer;
  tabs: readonly { value: TournamentTab }[];
  onTab: (tab: TournamentTab) => void;
  onView: (view: SheetView) => void;
}

/** What is on, what comes next and who leads; for the organiser, first what waits for them. */
export function Overview({ d, viewer, tabs, onTab, onView }: OverviewOf) {
  const colors = useColors();
  const { tournament: t, matches } = d;
  const { live, upcoming } = matchGroupsOf(matches);
  const played = matches.filter((m) => fitsStatus(m.status, "completed"));
  const todos = viewer.organiser ? todosOf(d) : [];
  const winner = winnerOf(d);
  const champions = d.entries.flatMap((e) => (e.team && winner?.teamIds.includes(e.team_id) ? [e.team] : []));
  const has = (tab: TournamentTab) => tabs.some((x) => x.value === tab);
  // A knockout is told by its rounds, not by points; who is in no group is on the full table.
  const tables = played.length > 0 && has("table") && t.tournament_format !== "knockout" ? tablesOf(d).filter(({ name }) => name !== NO_GROUP) : [];
  // One that should have been played by now does not stand before what does come.
  const now = new Date();
  const coming = upcoming.filter((m) => !isOverdue(m, now));
  const next = coming[0] && stageOf(coming[0]);
  const about = t.description?.trim();
  return (
    <>
      {todos.length > 0 ? (
        <List>
          {todos.map(({ key, title, note }) => {
            const { icon: Icon, tab, view } = TODO[key];
            return <Row key={key} testID={`todo-${key}`} title={title} note={note} lead={<Icon size={22} color={colors.onSoft} />} onPress={() => { if (tab) onTab(tab); if (view) onView(view); }} />;
          })}
        </List>
      ) : null}
      {has("auction") && (t.auction_status === "live" || t.auction_status === "paused") ? (
        <List><Row title="The player auction is on" note="Follow the bids as they come" lead={<Gavel size={22} color={colors.onSoft} />} onPress={() => onTab("auction")} /></List>
      ) : null}
      {champions.length > 0 ? (
        <List>{champions.map((team) => <Row key={team.id} title={team.name} note={winner?.words} lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={48} />} end={<Trophy size={24} color={colors.brand} />} onPress={() => go(`/teams/${team.id}`)} />)}</List>
      ) : null}
      <LiveNow matches={live} />
      {upcoming.length > 0 ? (
        <>
          <SectionTitle title={!coming.length ? "Not started" : next ? `Next: ${next}` : "Next"} action={upcoming.length > 2 ? `All ${upcoming.length}` : undefined} onAction={() => onTab("matches")} />
          <MatchRows matches={(coming.length ? coming : upcoming).slice(0, 2)} />
        </>
      ) : null}
      {tables.length > 0 ? (
        <>
          <SectionTitle title="Table" action="Full table" onAction={() => onTab("table")} />
          {/* The more groups there are, the fewer of each: the page has more to say. */}
          {tables.map((table) => <PointsTable key={table.name ?? ""} of={table} first={[4, 4, 2][tables.length] ?? 1} onTeam={(team) => onView({ team })} />)}
        </>
      ) : null}
      {has("stats") ? <LeadersBrief scope="tournament" id={t.id} name={t.name} played onMore={() => onTab("stats")} /> : null}
      {played.length > 0 ? (
        <>
          <SectionTitle title="Latest results" action={played.length > 2 ? `All ${played.length}` : undefined} onAction={() => onTab("matches")} />
          <MatchRows matches={played.slice(-2).reverse()} />
        </>
      ) : null}
      {matches.length === 0 && todos.length === 0 ? <NotBegun d={d} viewer={viewer} onView={onView} /> : null}
      {about ? <><SectionTitle title="About" /><T>{about}</T></> : null}
    </>
  );
}

/** Nothing to follow yet: what a captain who was sent the link came for. */
function NotBegun({ d, viewer, onView }: { d: TournamentPage; viewer: TournamentViewer; onView: (view: SheetView) => void }) {
  const { user } = useAuth();
  const n = teamsIn(d.entries).length;
  if (isTournamentOver(d.tournament.status)) return <Empty icon={Trophy} title="No match was played here" />;
  const asked = askedBy(viewer, d.entries).length > 0;
  return (
    <>
      <OwnRequests d={d} viewer={viewer} />
      <Empty
        icon={Trophy} title="It has not begun yet"
        note={`${n === 0 ? "No team is in so far." : n === 1 ? "One team is in so far." : `${n} teams are in so far.`} Matches, the table and the leaders come here.`}
        action={asked ? undefined : "Register a team"} onAction={() => (user ? onView("add") : go("/sign-in"))}
      />
    </>
  );
}
