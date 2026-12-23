import { useLocalSearchParams } from "expo-router";
import { Pencil, UserRound } from "lucide-react-native";
import { useState } from "react";
import { seasonFigures, usePlayerPage, type PlayerPage } from "@/data/pages";
import { MyPhoto } from "@/photo/my-photo";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { EntityHead } from "@/ui/entity";
import { Figures, type FigureRow } from "@/ui/figures";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useAuth } from "~/lib/auth";
import { cardDate } from "~/lib/dates";
import { playerDetailLine, playingRoleLabel } from "~/lib/player-profile";
import { inSeason } from "~/lib/season-stats";

const TEAMS_SHOWN = 3;

export default function Player() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Detail query={usePlayerPage(id)} what="player" icon={UserRound}>{(d) => <Profile {...d} />}</Detail>;
}

function Profile({ user, teams, seasons, batting, bowling, fielding, form }: PlayerPage) {
  const [season, setSeason] = useState("all");
  const [allTeams, setAllTeams] = useState(false);
  const mine = useAuth().user?.id === user.id;
  const of = <R extends Parameters<typeof inSeason>[0][number]>(rows: R[]) => (season === "all" ? rows : inSeason(rows, Number(season)));
  const bat = of(batting);
  const bowl = of(bowling);
  const f = seasonFigures(bat, bowl, of(fielding));
  const dash = (n: number | string | null) => n ?? "–";
  const batRows: FigureRow[] = [["Innings", f.innings], ["Highest", dash(f.highest)], ["Average", dash(f.average)], ["Strike rate", dash(f.strikeRate)], ["Fours", f.fours], ["Sixes", f.sixes]];
  const bowlRows: FigureRow[] = [["Overs", f.overs], ["Best", dash(f.best)], ["Economy", dash(f.economy)]];
  const detail = playerDetailLine(user as never, [playingRoleLabel(user.playing_role)]);
  return (
    <>
      <EntityHead title={user.full_name} note={[user.username ? `@${user.username}` : null, detail].filter(Boolean).join("\n")} lead={mine ? <MyPhoto name={user.full_name} url={user.avatar_url} /> : <Avatar name={user.full_name} url={user.avatar_url} size={84} />}>
        {mine ? <Button testID="edit-profile" size="sm" look="soft" icon={Pencil} label="Edit profile" onPress={() => go("/players/edit")} /> : null}
      </EntityHead>
      {seasons.length > 1 && <Segmented label="Season" value={season} onChange={setSeason} items={[{ value: "all", label: "All time" }, ...seasons.slice(0, 3).map((y) => ({ value: String(y), label: String(y) }))]} />}
      <Figures big rows={[["Matches", f.matches], ["Runs", f.runs], ["Wickets", f.wickets], ["Catches", f.catches]]} />
      {bat.length > 0 && <Figures title="Batting" rows={batRows} />}
      {bowl.some((b) => b.balls_bowled > 0) && <Figures title="Bowling" rows={bowlRows} />}
      {form.length > 0 && (
        <>
          <SectionTitle title="Latest matches" />
          <List>
            {form.map((r) => (
              <Row key={r.matchId} title={[r.bat, r.bowl].filter(Boolean).join("  ·  ") || "Did not bat or bowl"} note={r.date ? cardDate(r.date) : null} onPress={() => go(`/matches/${r.matchId}?tab=scorecard`)} />
            ))}
          </List>
        </>
      )}
      {teams.length > 0 && (
        <>
          <SectionTitle title="Teams" />
          <List>
            {teams.slice(0, allTeams ? undefined : TEAMS_SHOWN).map((t) => <Row key={t.id} title={t.name} lead={<Crest name={t.name} short={t.short_name} url={t.logo_url} size={36} />} onPress={() => go(`/teams/${t.id}`)} />)}
          </List>
          {teams.length > TEAMS_SHOWN && !allTeams && <Button wide look="soft" label={`All ${teams.length} teams`} onPress={() => setAllTeams(true)} />}
        </>
      )}
      {form.length === 0 && <T c="muted" center>No matches yet.</T>}
    </>
  );
}
