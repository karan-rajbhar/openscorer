import { useLocalSearchParams } from "expo-router";
import { UsersRound } from "lucide-react-native";
import { useTeamPage } from "@/data/pages";
import { MatchCard } from "@/matches/match-card";
import { Avatar, Crest } from "@/ui/avatar";
import { Detail } from "@/ui/detail";
import { EntityHead } from "@/ui/entity";
import { Figures } from "@/ui/figures";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { T } from "@/ui/text";
import { inSquadOrder } from "~/lib/player-order";

const ROLE: Record<string, string> = { captain: "Captain", vice_captain: "Vice-captain", wicket_keeper: "Wicket-keeper" };

export default function Team() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Detail query={useTeamPage(id)} what="team" icon={UsersRound}>
      {({ team, squad, matches }) => {
        const over = matches.filter((m) => m.status === "completed");
        const won = over.filter((m) => m.winning_team_id === team.id).length;
        const lost = over.filter((m) => m.winning_team_id && m.winning_team_id !== team.id).length;
        return (
          <>
            <EntityHead title={team.name} note={team.club?.name} lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={72} />}>
              {team.description ? <T c="muted">{team.description}</T> : null}
            </EntityHead>
            {over.length > 0 && <Figures big title={over.length >= 20 ? "Latest matches" : undefined} rows={[["Played", over.length], ["Won", won], ["Lost", lost], ["Other", over.length - won - lost]]} />}
            <SectionTitle title={`Squad (${squad.length})`} />
            {squad.length ? (
              <List>
                {inSquadOrder(squad).map((p) => (
                  <Row key={p.id} title={p.user?.full_name ?? "Player"} note={ROLE[p.role_in_team ?? ""] ?? null} lead={<Avatar name={p.user?.full_name ?? "Player"} url={p.user?.avatar_url} size={36} />} onPress={() => go(`/players/${p.user_id}`)} />
                ))}
              </List>
            ) : <T c="muted">Nobody is in this squad yet.</T>}
            {matches.length > 0 && <SectionTitle title="Matches" />}
            {matches.slice(0, 12).map((m) => <MatchCard key={m.id} match={m} />)}
          </>
        );
      }}
    </Detail>
  );
}
