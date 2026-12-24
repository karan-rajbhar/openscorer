import { View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import type { TeamPage } from "@/data/team";
import { squadNote } from "@/matches/match-words";
import { P } from "@/matches/score-picture";
import { PictureView } from "@/share/picture-view";
import { PictureFace } from "@/ui/avatar";
import { radius, useColors } from "@/ui/theme";
import { playersText } from "~/lib/auction/format";
import { inRoleOrder, squadText } from "./team";

/** A team's squad for its group. The link is that of the message with the names, which has a row of its own. */
export function SquadPicture({ d, onClose }: { d: TeamPage; onClose: () => void }) {
  const { team } = d;
  return (
    <PictureView called="the squad" says={`The squad of ${team.name}`} message={squadText(team, [], SITE_URL)} width={420} foot={team.club?.name} onClose={onClose}>
      <People d={d} />
    </PictureView>
  );
}

function People({ d: { team, squad } }: { d: TeamPage }) {
  const colors = useColors();
  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 14, gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <PictureFace name={team.name} short={team.short_name} url={team.logo_url} size={52} />
        <View style={{ flex: 1 }}>
          <P v="heading" numberOfLines={2}>{team.name}</P>
          <P v="small" c="muted">{playersText(squad.length)}</P>
        </View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 10 }}>
        {inRoleOrder(squad).map((p) => {
          const name = p.user?.full_name ?? "Player";
          const note = squadNote(p);
          return (
            <View key={p.id} style={{ width: "50%", flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 8 }}>
              <PictureFace round name={name} url={p.user?.avatar_url} size={36} />
              <View style={{ flex: 1 }}>
                <P v="label" numberOfLines={2}>{name}</P>
                {note ? <P v="tiny" c="muted" numberOfLines={1}>{note}</P> : null}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
