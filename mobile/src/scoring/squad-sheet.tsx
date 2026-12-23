import { useQuery } from "@tanstack/react-query";
import { Check, UserMinus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { Card } from "@/ui/card";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { callServer } from "~/app/matches/[id]/score/screen/call-server";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { removePlayerFromTeam, updatePlayerRole } from "~/app/teams/actions";
import { createClient } from "~/lib/firebase/client";
import { leadsTeam } from "~/lib/firebase/who-may";
import type { MatchTeam, TeamPlayer } from "~/lib/match-types";
import { Ask } from "./ask";
import { PlayerPicker, regularsOf } from "./player-picker";
import { roleTakes, SQUAD_ROLES, squadCount, squadRows, type SquadRow } from "./squad";
import { NO_SIGNAL } from "./words";

/** Both squads during the match: somebody more, who leads and keeps wicket, who is not here after all. */
export function SquadSheet({ s }: { s: LoadedScreen }) {
  return s.showAddPlayerDialog ? <Squads s={s} /> : null;
}

/** Its creator, captains and who runs its club: the server asks the same before a squad changes for good. */
function useRunsTeam(s: LoadedScreen, team: MatchTeam | null | undefined): boolean {
  const uid = s.user?.id;
  const leads = Boolean(uid && leadsTeam(team, uid));
  const clubId = team?.club_id;
  const club = useQuery({
    queryKey: ["app", "runsClub", clubId, uid],
    queryFn: async () => (await createClient().rpc<boolean>("is_club_admin", { p_club_id: clubId })).data === true,
    enabled: !leads && Boolean(uid && clubId) && !s.isOffline,
  });
  return leads || club.data === true;
}

function Squads({ s }: { s: LoadedScreen }) {
  const { battingTeam, bowlingTeam } = s;
  const [teamId, setTeamId] = useState<string | null>(battingTeam?.id ?? null);
  const [openId, setOpenId] = useState<string | null>(null);
  const batting = teamId !== bowlingTeam?.id;
  const team = batting ? battingTeam : bowlingTeam;
  const players = batting ? s.battingTeamPlayers : s.bowlingTeamPlayers;
  const rules = batting ? s.battingSide : s.fieldingSide;
  const runs = useRunsTeam(s, team);
  const rows = useMemo(
    () => squadRows({ players, batting, active: s.squadActiveIds, used: team ? s.squadUsedIds.get(team.id) : undefined, out: s.dismissedPlayerIds, rules }),
    [players, batting, s.squadActiveIds, team, s.squadUsedIds, s.dismissedPlayerIds, rules],
  );
  const open = rows.find((r) => r.id === openId);
  const back = () => setOpenId(null);
  if (!team) return null;
  if (open) {
    return (
      <Sheet open tall onClose={back} title={open.name} note={[team.name, open.tag?.toLowerCase()].filter(Boolean).join(", ")}>
        <Member key={open.id} s={s} team={team} players={players} row={open} onDone={back} />
      </Sheet>
    );
  }
  return (
    <Sheet open tall onClose={() => s.setShowAddPlayerDialog(false)} title="Squads" note="Somebody added can bat or bowl at once">
      <Segmented label="Side" value={team.id} onChange={setTeamId} items={[battingTeam, bowlingTeam].flatMap((t) => (t ? [{ value: t.id, label: t.name }] : []))} />
      <T v="small" c="muted" figures>{squadCount(rows.length)}</T>
      {s.isOffline && !s.addPlayerDisabledReason ? <T v="small" c="muted">No signal: somebody you add is kept on this phone and sent later.</T> : null}
      <PlayerPicker
        key={team.id}
        rows={rows}
        onOpen={runs ? setOpenId : undefined}
        onAdd={s.createPickedPlayer(batting ? "batting" : "bowling")}
        onAdded={(name) => toast.success(`${name} is in ${team.name} now`)}
        addDisabled={s.addPlayerDisabledReason}
        find={s.findPlayers}
        regulars={regularsOf(s)}
        busy={s.isProcessing}
      />
      {!runs && rows.length > 0 ? <T v="small" c="muted" center>{`Only those who run ${team.name} can change its captain or keeper, or take somebody out.`}</T> : null}
    </Sheet>
  );
}

/** One of a squad: what they are in it, and out of it while they have not played. */
function Member({ s, team, players, row, onDone }: { s: LoadedScreen; team: MatchTeam; players: TeamPlayer[]; row: SquadRow; onDone: () => void }) {
  const colors = useColors();
  /** What is being saved: a role, or that they leave. */
  const [busy, setBusy] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const has = players.find((p) => p.user_id === row.id)?.role_in_team;
  const save = async (what: string, work: () => Promise<{ error?: string }>, done: string) => {
    setBusy(what);
    const { error } = await callServer(work);
    if (!error) await s.refreshSquads();
    setBusy(null);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success(done);
    onDone();
  };
  return (
    <>
      {s.isOffline ? <T v="small" c="muted">{NO_SIGNAL}</T> : null}
      <List>
        {SQUAD_ROLES.map(([role, label]) => {
          const is = has === role;
          const word = label.toLowerCase();
          return (
            <Row
              key={role}
              testID={`role-${role}`}
              title={label}
              note={is ? "Tap to take it back" : roleTakes(role, row.id, players)}
              chosen={is}
              disabled={Boolean(busy) || s.isOffline}
              end={busy === role ? <ActivityIndicator color={colors.primary} /> : is ? <Check size={20} color={colors.onSoft} /> : <View />}
              onPress={() => void save(role, () => updatePlayerRole(team.id, row.id, is ? "player" : role), is ? `${row.name} is no longer ${word}` : `${row.name} is ${word} of ${team.name}`)}
            />
          );
        })}
      </List>
      {!row.removable ? (
        <T v="small" c="muted" center>Has played in this match, so they stay in the squad.</T>
      ) : asked ? (
        <Card style={{ padding: 16 }}>
          <Ask id="player" title={`Remove ${row.name}?`} note={`They leave ${team.name}, for its other matches too. Their runs and wickets stay.`} yes="Remove" busy={busy === "leaves"} onKeep={() => setAsked(false)} onYes={() => void save("leaves", () => removePlayerFromTeam(team.id, row.id), `${row.name} is out of ${team.name}`)} />
        </Card>
      ) : (
        <List>
          <Row testID="remove-from-squad" danger icon={UserMinus} title={`Remove from ${team.name}`} disabled={Boolean(busy) || s.isOffline} onPress={() => setAsked(true)} />
        </List>
      )}
    </>
  );
}
