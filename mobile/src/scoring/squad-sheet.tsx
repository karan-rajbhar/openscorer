import { useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, UserCog, UserMinus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { readNamesAgain } from "@/data/list-query";
import { useTeamViewer } from "@/data/team";
import { replacePath } from "@/matches/replace";
import { NameForm } from "@/teams/name-form";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Sheet, useKeyboardUp } from "@/ui/sheet";
import { IN_SHEET, Swipe } from "@/ui/swipe";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { callServer } from "~/app/matches/[id]/score/screen/call-server";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { useSave } from "~/app/matches/[id]/score/useSave";
import { removePlayerFromTeam, updatePlayerRole } from "~/app/teams/actions";
import { correctName } from "~/lib/correct-name";
import type { MatchTeam, TeamPlayer } from "~/lib/match-types";
import { guestNote } from "~/lib/squad-claims";
import { Ask } from "./ask";
import { joining, PlayerPicker } from "./player-picker";
import { roleTakes, SQUAD_ROLES, squadCount, squadRows, type SquadRow } from "./squad";
import { NO_SIGNAL, SAVING_LAST } from "./words";

/** Both squads during the match: somebody more, who leads and keeps wicket, who is not here after all. */
export function SquadSheet({ s }: { s: LoadedScreen }) {
  return s.showAddPlayerDialog ? <Squads s={s} /> : null;
}

function Squads({ s }: { s: LoadedScreen }) {
  const { battingTeam, bowlingTeam } = s;
  const [teamId, setTeamId] = useState<string | null>(battingTeam?.id ?? null);
  const [openId, setOpenId] = useState<string | null>(null);
  // A finger is then on its way to a name that was found, and what is typed would go with the side.
  const typing = useKeyboardUp();
  const batting = teamId !== bowlingTeam?.id;
  const team = batting ? battingTeam : bowlingTeam;
  const players = batting ? s.battingSquad : s.bowlingSquad;
  const rules = batting ? s.battingSide : s.fieldingSide;
  // A match brings its teams' names and colours, not who runs them: the server knows that.
  const manages = useTeamViewer(team?.id ?? "")?.manages;
  const rows = useMemo(
    () => squadRows({ players, batting, active: s.squadActiveIds, used: team ? s.squadUsedIds.get(team.id) : undefined, out: s.dismissedPlayerIds, rules }),
    [players, batting, s.squadActiveIds, team, s.squadUsedIds, s.dismissedPlayerIds, rules],
  );
  const open = rows.find((r) => r.id === openId);
  // Taken out, and perhaps added again: that does not open them.
  if (openId && !open) setOpenId(null);
  const back = () => setOpenId(null);
  if (!team) return null;
  if (open) {
    return (
      <Sheet open tall onClose={back} title={open.name} note={[team.name, open.tag?.toLowerCase()].filter(Boolean).join(", ")}>
        <Member key={open.id} s={s} team={team} players={players} row={open} onDone={back} />
      </Sheet>
    );
  }
  const sides = [battingTeam, bowlingTeam].flatMap((t) => (t ? [{ value: t.id, label: t.name }] : []));
  return (
    <Sheet open tall onClose={() => s.setShowAddPlayerDialog(false)} title="Squads" note="Somebody added can bat or bowl at once">
      <Segmented label="Side" value={team.id} onChange={setTeamId} items={sides} />
      <Swipe items={typing ? [] : sides} value={team.id} onChange={setTeamId} style={IN_SHEET}>
        <T v="small" c="muted" figures>{squadCount(rows.length)}</T>
        {s.isOffline ? <T v="small" c="muted">No signal: somebody you add is kept on this phone and sent later.</T> : null}
        <PlayerPicker
          key={team.id}
          rows={rows}
          onOpen={manages ? setOpenId : undefined}
          joins={joining(s, batting ? "batting" : "bowling")}
          onAdded={(name) => toast.success(`${name} is in ${team.name} now`)}
        />
        {manages === false && rows.length > 0 ? <T v="small" c="muted" center>{`Only those who run ${team.name} can change its captain or keeper, or take somebody out.`}</T> : null}
      </Swipe>
    </Sheet>
  );
}

/** One of a squad: what they are in it, their name while they have no account, and out of it while they have not played. */
function Member({ s, team, players, row, onDone }: { s: LoadedScreen; team: MatchTeam; players: TeamPlayer[]; row: SquadRow; onDone: () => void }) {
  const colors = useColors();
  const queries = useQueryClient();
  const { saving, save: send } = useSave(`member:${team.id}:${row.id}`, onDone);
  const viewer = useTeamViewer(team.id, row.id);
  const from = viewer?.guests?.[row.id];
  /** What was tapped here: a role, their name, or that they leave. */
  const [tapped, setTapped] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const [naming, setNaming] = useState(false);
  const has = players.find((p) => p.user_id === row.id)?.role_in_team;
  const save = (what: string, work: () => Promise<{ error?: string | null }>, done: string) => {
    setTapped(what);
    send(async () => {
      const { error } = await callServer(work);
      if (!error) await s.refreshSquads();
      if (error) toast.error(error);
      else toast.success(done);
      return !error;
    });
  };
  if (naming) {
    const correct = (name: string) => save("name", async () => {
      const answer = await correctName(team.id, row.id, name);
      // The match and the team lie open under this page.
      if (!answer.error) void readNamesAgain(queries);
      return answer;
    }, `${row.name} is now ${name}`);
    return <NameForm name={row.name} busy={saving} stopped={s.isOffline ? NO_SIGNAL : null} onSave={correct} onKeep={() => setNaming(false)} />;
  }
  return (
    <>
      {s.isOffline || (saving && !tapped) ? <T v="small" c="muted">{saving ? SAVING_LAST : NO_SIGNAL}</T> : null}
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
              disabled={saving || s.isOffline}
              end={saving && tapped === role ? <ActivityIndicator color={colors.primary} /> : is ? <Check size={20} color={colors.onSoft} /> : <View />}
              onPress={() => save(role, () => updatePlayerRole(team.id, row.id, is ? "player" : role), is ? `${row.name} is no longer ${word}` : `${row.name} is ${word} of ${team.name}`)}
            />
          );
        })}
      </List>
      {from ? <T testID="from-team" v="small" c="muted" center>{`From ${from.name}. ${from.cup ? guestNote(from) : "Only that team can correct the name"}.`}</T> : viewer?.claims[row.id] ? (
        <List>
          <Row testID="correct-name" icon={Pencil} title="Correct the name" note="If it was misspelt" disabled={saving || s.isOffline} onPress={() => setNaming(true)} />
        </List>
      ) : null}
      {!row.removable ? (
        <>
          <T v="small" c="muted" center>Has played in this match, so they stay in the squad.</T>
          <Button testID="somebody-else" wide look="soft" icon={UserCog} label="Somebody else played" onPress={() => { s.setShowAddPlayerDialog(false); go(replacePath(s.matchId, row.id)); }} />
        </>
      ) : asked ? (
        <Card style={{ padding: 16 }}>
          <Ask id="player" title={`Remove ${row.name}?`} note={`They leave ${team.name}, for its other matches too. Their runs and wickets stay.`} yes="Remove" busy={saving} onKeep={() => setAsked(false)} onYes={() => save("leaves", () => removePlayerFromTeam(team.id, row.id), `${row.name} is out of ${team.name}`)} />
        </Card>
      ) : (
        <List>
          <Row testID="remove-from-squad" danger icon={UserMinus} title={`Remove from ${team.name}`} disabled={saving || s.isOffline} onPress={() => setAsked(true)} />
        </List>
      )}
    </>
  );
}
