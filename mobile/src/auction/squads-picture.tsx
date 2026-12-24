import { View } from "react-native";
import { P } from "@/matches/score-picture";
import { PictureView } from "@/share/picture-view";
import { PictureFace } from "@/ui/avatar";
import { radius, useColors } from "@/ui/theme";
import { auctionUrl } from "./links";
import { CARD, columnsOf, GAP, squadsOf, widthOf } from "./picture-words";
import type { LiveAuction } from "./use-live-auction";

type Squad = ReturnType<typeof squadsOf>["teams"][number];

/** All the squads for the group, side by side. */
export function SquadsPicture({ now, onClose }: { now: LiveAuction; onClose: () => void }) {
  const { name, facts, teams } = squadsOf(now);
  const columns = columnsOf(teams.map((team) => team.players.length));
  const rows = teams.flatMap((_, i) => (i % columns ? [] : [teams.slice(i, i + columns)]));
  return (
    <PictureView called="the squads" says={`The squads of ${name}`} message={`${name}: auction squads\n${auctionUrl(now.id)}`} width={widthOf(columns)} onClose={onClose}>
      <View style={{ paddingHorizontal: 4 }}>
        <P v="title" numberOfLines={2}>{name}</P>
        <P v="small" c="muted">{facts}</P>
      </View>
      {rows.map((row) => <View key={row[0]!.id} style={{ flexDirection: "row", justifyContent: "center", gap: GAP }}>{row.map((team) => <TeamCard key={team.id} team={team} />)}</View>)}
    </PictureView>
  );
}

const LINE = { fontSize: 15, lineHeight: 20 } as const;

function TeamCard({ team: { name, short, logo, colour, players, spent } }: { team: Squad }) {
  const colors = useColors();
  return (
    <View style={{ width: CARD, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, overflow: "hidden" }}>
      <View style={{ height: 5, backgroundColor: colour ?? colors.brand }} />
      <View style={{ flexGrow: 1, padding: 12, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <PictureFace name={name} short={short} url={logo} size={36} />
          <P v="strong" numberOfLines={2} style={{ flex: 1 }}>{name}</P>
        </View>
        <View style={{ flexGrow: 1, gap: 2 }}>
          {players.map((player, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 8 }}>
              <P numberOfLines={2} style={{ ...LINE, flex: 1 }}>{player.name}</P>
              <P v="strong" figures style={LINE}>{player.price}</P>
            </View>
          ))}
          {players.length ? null : <P c="muted" style={LINE}>No players</P>}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingTop: 7, borderTopWidth: 1, borderTopColor: colors.border }}>
          <P v="small" c="muted">Spent</P>
          <P v="label" c="link" figures>{spent}</P>
        </View>
      </View>
    </View>
  );
}
