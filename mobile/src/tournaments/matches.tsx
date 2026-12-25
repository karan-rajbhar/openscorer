import { CalendarClock, CalendarDays, Clock, Share2 } from "lucide-react-native";
import { Fragment, useState } from "react";
import { ScrollView, View } from "react-native";
import type { CupMatch, TournamentPage } from "@/data/tournament";
import { isOverdue } from "@/matches/list-parts";
import { MatchCard } from "@/matches/match-card";
import { MatchRows } from "@/matches/match-rows";
import { Crest } from "@/ui/avatar";
import { IconButton } from "@/ui/button";
import { List, Row, SectionTitle } from "@/ui/list";
import { Press } from "@/ui/press";
import { Empty } from "@/ui/states";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius, TOUCH, useColors } from "@/ui/theme";
import { isBracketFormat, isTournamentOver } from "~/app/tournaments/rules";
import { fitsStatus, matchGroupsOf } from "~/lib/match-groups";
import { teamsIn } from "./page";
import { byStage, stageOf } from "./rounds";
import type { SheetView } from "./sheet";
import { matchesOf, playedOf } from "./table";

/** On now: a card each, or a line each when there are many. */
export function LiveNow({ matches }: { matches: CupMatch[] }) {
  if (matches.length > 2) return <MatchRows matches={matches} />;
  return matches.map((m) => <MatchCard key={m.id} match={m} stage={stageOf(m)} />);
}

/** Up to here a team is found by looking. */
const FEW_TEAMS = 4;
const PARTS = [{ value: "upcoming", label: "Upcoming" }, { value: "results", label: "Results" }] as const;

export function Matches({ d, organiser, onView }: { d: TournamentPage; organiser: boolean; onView: (view: SheetView) => void }) {
  const [team, setTeam] = useState<string | null>(null);
  const [asked, setAsked] = useState<(typeof PARTS)[number]["value"] | null>(null);
  const { tournament: t, matches } = d;
  if (!matches.length) return <NoMatches d={d} organiser={organiser} onView={onView} />;
  const some = (part: "upcoming" | "results", of: CupMatch[]) => of.filter((m) => fitsStatus(m.status, part === "upcoming" ? "scheduled" : "completed"));
  const both = some("upcoming", matches).length > 0 && some("results", matches).length > 0;
  // Where the action is: nothing left to come, and it opens with the results.
  const part = (both && asked) || (some("upcoming", matches).length > 0 ? "upcoming" : "results");
  const shown = team ? matchesOf(team, matches) : matches;
  const rows = part === "upcoming" ? some(part, shown) : playedOf(shown);
  const now = new Date();
  const late = rows.filter((m) => isOverdue(m, now));
  const teams = [...new Map(matches.flatMap((m) => [m.team1, m.team2]).map((x) => [x.id, x])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const toCome = part === "upcoming" && !isTournamentOver(t.status);
  const move = organiser && toCome;
  const rowsOf = (listed: CupMatch[]) => (
    <MatchRows matches={listed} end={move ? (m) => <IconButton icon={CalendarClock} label={`Day, time, ground or umpires of ${m.team1.name} v ${m.team2.name}`} onPress={() => onView({ move: m.id })} /> : undefined} />
  );
  return (
    <>
      {teams.length > FEW_TEAMS ? <TeamFilter teams={teams} value={team} onChange={setTeam} /> : null}
      <LiveNow matches={matchGroupsOf(shown).live} />
      {both ? <Segmented label="Which matches" items={PARTS} value={part} onChange={setAsked} /> : null}
      {toCome ? (
        <List>
          {organiser
            ? <Row icon={Clock} title="Times" note="Move, plan again or send" onPress={() => onView("times")} />
            : <Row icon={Share2} title="Send the times" note="A picture or text for your group" onPress={() => onView("send")} />}
        </List>
      ) : null}
      {byStage(rows.filter((m) => !late.includes(m)), d).map(({ stage, matches: listed }) => (
        <Fragment key={`${part} ${team} ${stage}`}>
          {stage ? <SectionTitle title={stage} /> : null}
          {rowsOf(listed)}
        </Fragment>
      ))}
      {late.length > 0 ? <><SectionTitle title="Not started" />{rowsOf(late)}</> : null}
      {rows.length > 0 ? null : both || team ? <T c="muted" center style={{ paddingVertical: 24 }}>{part === "upcoming" ? "Nothing more to come." : "No results yet."}</T> : null}
    </>
  );
}

function NoMatches({ d, organiser, onView }: { d: TournamentPage; organiser: boolean; onView: (view: SheetView) => void }) {
  if (!organiser || isTournamentOver(d.tournament.status)) return <Empty icon={CalendarDays} title="No matches yet" note="They come here once the organiser has made them." />;
  if (teamsIn(d.entries).length < 2) return <Empty icon={CalendarDays} title="No matches yet" note="Two teams are needed first." action="Add teams" onAction={() => onView("add")} />;
  return isBracketFormat(d.tournament.tournament_format)
    ? <Empty icon={CalendarDays} title="No matches yet" note="You see each round before it is made." action="Make the first round" onAction={() => onView("round")} />
    : <Empty icon={CalendarDays} title="No matches yet" note="Everyone against everyone, all at once. You can move each one later." action="Make the matches" onAction={() => onView("fixtures")} />;
}

/** One team's matches only; tapped again, all of them. */
function TeamFilter({ teams, value, onChange }: { teams: CupMatch["team1"][]; value: string | null; onChange: (id: string | null) => void }) {
  const colors = useColors();
  return (
    // To the edges of the page, as it goes on past them.
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
      {teams.map((t) => {
        const on = t.id === value;
        return (
          <Press
            key={t.id} testID={`filter-${t.name}`} feel="tick" ink={on ? colors.onPrimary : colors.foreground} onPress={() => onChange(on ? null : t.id)}
            accessibilityLabel={`Only ${t.name}`} accessibilityState={{ selected: on }}
            style={{ minHeight: TOUCH, borderRadius: radius.full, borderWidth: 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.card }}
          >
            <View style={{ minHeight: TOUCH - 2, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 10, paddingRight: 14 }}>
              <Crest name={t.name} short={t.short_name} url={t.logo_url} size={26} />
              <T v="label" c={on ? "onPrimary" : "foreground"} numberOfLines={1} style={{ maxWidth: 160 }}>{t.name}</T>
            </View>
          </Press>
        );
      })}
    </ScrollView>
  );
}
