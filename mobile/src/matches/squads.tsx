import { View } from "react-native";
import { Avatar } from "@/ui/avatar";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { T } from "@/ui/text";
import type { Match } from "~/lib/match-types";
import { inSquadOrder } from "~/lib/player-order";

export function Squads({ match }: { match: Match }) {
  return (
    <>
      {[match.team1, match.team2].map((t) => (
        <View key={t.id} style={{ gap: 10 }}>
          <SectionTitle title={t.name} />
          {t.team_players?.length ? (
            <List>
              {inSquadOrder(t.team_players).map((p) => (
                <Row
                  key={p.user_id}
                  title={p.user?.full_name ?? "Player"}
                  note={p.role_in_team === "captain" ? "Captain" : p.role_in_team === "vice_captain" ? "Vice-captain" : p.role_in_team === "wicket_keeper" ? "Wicket-keeper" : null}
                  lead={<Avatar name={p.user?.full_name ?? "Player"} url={p.user?.avatar_url} size={36} />}
                  onPress={() => go(`/players/${p.user_id}`)}
                />
              ))}
            </List>
          ) : <T c="muted">No squad yet.</T>}
        </View>
      ))}
    </>
  );
}
