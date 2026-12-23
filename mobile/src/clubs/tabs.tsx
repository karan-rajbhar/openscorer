import { Mail, Plus, Search, Trophy, UserPlus, UsersRound } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useClubMembers, type ClubTeam } from "@/data/club";
import { useAct } from "@/data/use-act";
import { Leaders } from "@/leaders/leaders";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { revokeClubInvite } from "~/app/clubs/actions";
import { clubSeasonOf } from "~/lib/club-seasons";
import { cardDate } from "~/lib/dates";
import { todayLocalDateInput } from "~/lib/local-datetime";
import { inMemberOrder, seasonChoices, teamNote, tournamentNote } from "./club";
import { ClubFigures } from "./club-figures";
import type { ViewProps } from "./club-sheet";
import { MemberRows } from "./member-rows";
import { SeasonPick } from "./season-pick";

type TabProps = Omit<ViewProps, "onClose">;

export function Teams({ d: { teams }, viewer, onView }: TabProps) {
  const add = viewer?.isAdmin ? () => onView({ at: "add-team" }) : undefined;
  if (!teams.length) return <Empty icon={UsersRound} title="No teams yet" note="The club's teams and their squads will be here." action={add && "Add a team"} onAction={add} />;
  return (
    <>
      {add ? <Button testID="add-team" size="sm" look="soft" icon={Plus} label="Add a team" onPress={add} /> : null}
      <List>{teams.map((t) => <TeamRow key={t.id} team={t} />)}</List>
    </>
  );
}

const TeamRow = ({ team }: { team: ClubTeam }) => (
  <Row title={team.name} note={teamNote(team)} lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={40} />} onPress={() => go(`/teams/${team.id}`)} />
);

export function Stats({ d: { club } }: TabProps) {
  return (
    <>
      <ClubFigures id={club.id} />
      <Leaders scope="club" id={club.id} name={club.name} />
    </>
  );
}

export function Tournaments({ d: { club, tournaments, seasons }, viewer }: TabProps) {
  const [season, setSeason] = useState("");
  const add = viewer?.isAdmin ? () => go(`/tournaments/create?clubId=${club.id}`) : undefined;
  if (!tournaments.length) return <Empty icon={Trophy} title="No tournaments yet" note="Its leagues and cups will be here, with their tables." action={add && "New tournament"} onAction={add} />;
  const dated = tournaments.map((t) => ({ ...t, date: t.start_date }));
  const choices = seasonChoices(seasons, dated);
  const shown = season ? dated.filter((t) => clubSeasonOf(t, seasons) === season) : dated;
  const today = todayLocalDateInput();
  return (
    <>
      {add || choices.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <SeasonPick seasons={choices} value={season} onChange={setSeason} />
          {add ? <Button testID="new-tournament" size="sm" look="soft" icon={Plus} label="New tournament" onPress={add} /> : null}
        </View>
      ) : null}
      {shown.length ? (
        <List>
          {shown.map((t) => {
            const { dates, on } = tournamentNote(t, today);
            return <Row key={t.id} icon={Trophy} title={t.name} note={dates} end={on ? <Chip tone="soft" label="On now" /> : undefined} onPress={() => go(`/tournaments/${t.id}`)} />;
          })}
        </List>
      ) : <T c="muted" center>No tournaments in this season.</T>}
    </>
  );
}

/** Drawn at a time: a page that scrolls draws all it has. */
const MEMBERS_SHOWN = 30;
/** Fewer than this are seen at a glance. */
const SEARCH_FROM = 11;

export function Members({ d: { club }, viewer, onView }: TabProps) {
  const [shown, setShown] = useState(MEMBERS_SHOWN);
  // Who does not run the club is given a hundred at first.
  const query = useClubMembers(club.id, shown > 100 ? shown : undefined);
  const { act, busy } = useAct();
  const people = inMemberOrder(query.data?.members ?? []);
  const invites = viewer?.invites ?? [];
  const more = people.length > shown || Boolean(query.data?.more);
  const count = query.data?.more ? viewer?.members : people.length;
  return (
    <>
      {viewer?.isAdmin || people.length >= SEARCH_FROM ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {viewer?.isAdmin ? <Button testID="invite-members" size="sm" look="soft" icon={UserPlus} label="Invite members" onPress={() => onView({ at: "invite" })} /> : null}
          {people.length >= SEARCH_FROM ? <Button testID="find-member" size="sm" look="outline" icon={Search} label="Find a member" onPress={() => onView({ at: "find" })} /> : null}
        </View>
      ) : null}
      {invites.length > 0 && (
        <>
          <SectionTitle title="Invited, not here yet" />
          <List>
            {invites.map((i) => (
              <Row
                key={i.id} icon={Mail} title={i.email} note={i.created_at ? `Since ${cardDate(i.created_at)}` : null}
                end={<Button size="sm" look="ghost" label="Take back" disabled={busy} onPress={() => void act(() => revokeClubInvite(club.id, i.id), "The invitation is taken back")} />}
              />
            ))}
          </List>
        </>
      )}
      {count ? <SectionTitle title={`${count} ${count === 1 ? "member" : "members"}`} /> : null}
      {!query.data ? (
        loadState(query) === "loading" ? <Bone height={320} round={radius.lg} /> : <CouldNotLoad what="the members" error={query.error} onRetry={() => void query.refetch()} />
      ) : people.length ? (
        <MemberRows members={people.slice(0, shown)} viewer={viewer} onMore={(member) => onView({ at: "member", member })} />
      ) : <Empty icon={UsersRound} title="No members yet" note="Those who join the club will be here." />}
      {more ? <Button wide look="soft" label="Show more" busy={query.isPlaceholderData} onPress={() => setShown(shown + 50)} /> : null}
    </>
  );
}
