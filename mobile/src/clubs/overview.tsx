import { ImagePlus, Mail, UserPlus, UsersRound, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Share, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import type { Club, ClubTeam } from "@/data/club";
import { LeadersBrief } from "@/leaders/leaders";
import { MatchCard } from "@/matches/match-card";
import { MatchRows } from "@/matches/match-rows";
import { Crest } from "@/ui/avatar";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Press } from "@/ui/press";
import { Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { formatClubType } from "~/lib/cricket";
import { clubLinkText, clubToDo, type ClubTab, type ToDo } from "./club";
import { ClubFigures } from "./club-figures";
import type { ViewProps } from "./club-sheet";
import { CrestSheet } from "./crest-photo";

/** More than these would push everything else off the page. */
const LIVE_SHOWN = 2;
const TEAMS_SHOWN = 8;

/** What is on, what comes next, who leads; for who runs the club, first what waits. */
export function Overview({ d, viewer, onView, onTab }: Omit<ViewProps, "onClose"> & { onTab: (tab: ClubTab) => void }) {
  const { club, teams, live, next, last } = d;
  const played = live.length + last.length > 0;
  const around = [...next, ...last];
  const waits = viewer ? clubToDo(club, teams.length, viewer) : [];
  const about = club.description || club.founded_year || (club.club_type && club.club_type !== "community");
  if (!waits.length && !live.length && !around.length && !teams.length && !about) {
    return <Empty icon={UsersRound} title="Just begun" note={`The matches, teams and players of ${club.name} will be here.`} action="Share the club" onAction={() => void Share.share({ message: clubLinkText(club, SITE_URL) }).catch(() => undefined)} />;
  }
  return (
    <>
      {viewer && waits.length ? <ToDos waits={waits} club={club} invites={viewer.invites.length} onView={onView} onTab={onTab} /> : null}
      {live.slice(0, LIVE_SHOWN).map((m) => <MatchCard key={m.id} match={m} />)}
      {around.length > 0 && (
        <>
          <SectionTitle title={next.length && last.length ? "Next and last" : next.length ? "Next match" : "Last match"} action="All matches" onAction={() => onTab("matches")} />
          <MatchRows matches={around} />
        </>
      )}
      {played && <ClubFigures id={club.id} />}
      {played && <LeadersBrief scope="club" id={club.id} name={club.name} played={played} onMore={() => onTab("stats")} />}
      {teams.length > 0 && <TeamCrests teams={teams} onAll={() => onTab("teams")} />}
      {about ? <About club={club} /> : null}
    </>
  );
}

function ToDos({ waits, club, invites, onView, onTab }: { waits: ToDo[]; club: Club; invites: number } & Pick<ViewProps, "onView"> & { onTab: (tab: ClubTab) => void }) {
  const [crest, setCrest] = useState(false);
  const WORDS: Record<ToDo, { icon: LucideIcon; title: string; note: string; open: () => void }> = {
    invites: { icon: Mail, title: `${invites} ${invites === 1 ? "invitation is" : "invitations are"} waiting`, note: "Nobody signed in with them yet", open: () => onTab("members") },
    teams: { icon: UsersRound, title: "Add the first team", note: "One there is, or a new one", open: () => onView({ at: "add-team" }) },
    crest: { icon: ImagePlus, title: "Add a crest", note: "It stands beside the club's name everywhere", open: () => setCrest(true) },
    members: { icon: UserPlus, title: "Invite your members", note: "By a link or by email", open: () => onView({ at: "invite" }) },
  };
  return (
    <>
      <SectionTitle title="To do" />
      <List>{waits.map((w) => <Row key={w} testID={`todo-${w}`} icon={WORDS[w].icon} title={WORDS[w].title} note={WORDS[w].note} onPress={WORDS[w].open} />)}</List>
      <CrestSheet of={{ kind: "club", id: club.id }} hasCrest={false} open={crest} onClose={() => setCrest(false)} />
    </>
  );
}

/** Four to a line, two lines: a row that slides would take the finger from the tabs. */
function TeamCrests({ teams, onAll }: { teams: ClubTeam[]; onAll: () => void }) {
  return (
    <>
      <SectionTitle title="Teams" action={teams.length > TEAMS_SHOWN ? `All ${teams.length}` : undefined} onAction={onAll} />
      <Card style={{ flexDirection: "row", flexWrap: "wrap", padding: 6, rowGap: 4 }}>
        {teams.slice(0, TEAMS_SHOWN).map((t) => (
          <Press key={t.id} onPress={() => go(`/teams/${t.id}`)} accessibilityLabel={t.name} style={{ width: "25%", borderRadius: radius.md }}>
            <View style={{ alignItems: "center", gap: 6, paddingHorizontal: 4, paddingVertical: 10 }}>
              <Crest name={t.name} short={t.short_name} url={t.logo_url} size={48} />
              <T v="tiny" center numberOfLines={2} maxFontSizeMultiplier={1.2}>{t.name}</T>
            </View>
          </Press>
        ))}
      </Card>
    </>
  );
}

function About({ club }: { club: Club }) {
  const facts = [club.founded_year ? `Founded ${club.founded_year}` : null, club.club_type && club.club_type !== "community" ? `${formatClubType(club.club_type)} club` : null].filter(Boolean).join(" · ");
  return (
    <>
      <SectionTitle title="About" />
      <Card style={{ padding: 16, gap: 8 }}>
        {club.description ? <T selectable>{club.description}</T> : null}
        {facts ? <T v="small" c="muted">{facts}</T> : null}
      </Card>
    </>
  );
}
