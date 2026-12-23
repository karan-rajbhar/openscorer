import { Square, SquareCheck, UserPlus } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import type { SetupTeam } from "~/app/matches/create/match-setup";
import { addExistingPlayersQuick, createPlayerQuick } from "~/app/teams/actions";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { noteMyPlayers } from "~/lib/my-players";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { newActionId } from "~/lib/offline-queue";
import { lookUpPlayers } from "~/lib/player-lookup";
import { playerMatches, teammatesOf, typedHandle } from "~/lib/player-search";
import { rememberPlayer } from "~/lib/recent-players";
import { playersWords, type Side } from "./setup";
import type { NewMatch } from "./use-new-match";
import { whoCanJoin, type Person } from "./who-can-join";

/** Who is in a side, and more of them in one go: ticked from the people you play with, or typed. All of it can wait. */
export function PlayersSheet({ m, open, side, onClose }: { m: NewMatch; open: boolean; side: Side; onClose: () => void }) {
  const team = m.sides[side];
  const [ticked, setTicked] = useState<readonly Person[]>([]);
  const [adding, setAdding] = useState(false);
  if (!team) return null;
  const count = team.player_count ?? 0;
  const more = m.mayAddTo(team);
  const close = () => {
    setTicked([]);
    onClose();
  };
  const add = async () => {
    setAdding(true);
    const { data, error } = await addExistingPlayersQuick(team.id, ticked.map((p) => p.id)).catch(() => ({ data: null, error: NETWORK_ERROR_MESSAGE }));
    setAdding(false);
    if (!data) return void toast.error(error ?? "They were not added. Try again.");
    m.joined(team.id, data.added.map((p) => ({ id: p.user_id, name: p.full_name })));
    const [refused] = data.refused;
    if (!refused) return close();
    const left = ticked.filter((p) => data.refused.some((r) => r.user_id === p.id));
    setTicked([]);
    toast.error(`${left.map((p) => p.name).join(", ")} could not be added: ${refused.reason}`);
  };
  return (
    <Sheet
      open={open} tall={more} onClose={close} title={team.name}
      note={count ? `${playersWords(count)}. Others can join while you score.` : "Players can also join while you score."}
      footer={ticked.length > 0 ? <Button testID="add-ticked" wide label={`Add ${playersWords(ticked.length)}`} busy={adding} onPress={() => void add()} /> : undefined}
    >
      {team.players?.length ? <T c="muted">{team.players.map((p) => p.name).join(", ")}</T> : null}
      {more ? <Joining m={m} team={team} other={m.sides[side === 1 ? 2 : 1]} ticked={ticked} onTicked={setTicked} stopped={adding} /> : null}
    </Sheet>
  );
}

function Joining({ m, team, other, ticked, onTicked, stopped }: { m: NewMatch; team: SetupTeam; other?: SetupTeam; ticked: readonly Person[]; onTicked: (people: readonly Person[]) => void; stopped: boolean }) {
  const colors = useColors();
  const [query, setQuery] = useState("");
  const [making, setMaking] = useState(false);
  const typed = query.trim().replace(/\s+/g, " ");
  const clubId = m.club?.id ?? team.club_id;
  const regulars = useMyPlayers(m.uid);
  // Strangers from three letters on, as on the site.
  const find = useCallback((name: string) => lookUpPlayers(name, { clubId }), [clubId]);
  const search = usePlayerSearch(typed.length > 2 ? typed : "", find);
  const people = whoCanJoin({ typed, regulars, teammates: teammatesOf(m.teams), found: search.players, ticked, team, other });
  const inTeam = typed ? (team.players ?? []).filter((p) => playerMatches(typed, p)) : [];
  const same = useSameNameCheck(typed, people, team.players);
  const isTicked = (id: string) => ticked.some((p) => p.id === id);
  const tick = (person: Person) => {
    onTicked(isTicked(person.id) ? ticked.filter((p) => p.id !== person.id) : [...ticked, person]);
    setQuery("");
  };
  // The same request sent again after no answer came is one player, not two.
  const request = useRef({ name: "", id: "" });
  const make = async () => {
    if (!same.allow()) return;
    if (request.current.name !== typed) request.current = { name: typed, id: newActionId() };
    setMaking(true);
    const { data, error } = await createPlayerQuick(team.id, typed, null, request.current.id).catch(() => ({ data: null, error: NETWORK_ERROR_MESSAGE }));
    setMaking(false);
    if (!data) return void toast.error(error ?? "The player was not added. Try again.");
    request.current = { name: "", id: "" };
    const player = { id: data.user_id, name: data.full_name };
    rememberPlayer(player);
    noteMyPlayers([player], team.name);
    m.joined(team.id, [player]);
    setQuery("");
  };
  const looking = search.status === "searching";
  return (
    <>
      <SearchField value={query} onChange={setQuery} placeholder="Find or add a player" />
      {inTeam.length > 0 ? <T v="small" c="muted">{`In the team already: ${inTeam.map((p) => p.name).join(", ")}`}</T> : null}
      {people.length > 0 ? (
        <>
          {typed ? null : <T v="label" c="muted">People you play with</T>}
          <List>
            {people.map((p) => (
              <Row
                key={p.id} testID={`tick-${p.name}`} title={p.name} note={p.note} chosen={isTicked(p.id)} disabled={stopped || making} lead={<Avatar name={p.name} url={p.photo} size={36} />}
                end={isTicked(p.id) ? <SquareCheck size={22} color={colors.onSoft} /> : <Square size={22} color={colors.mutedText} />} onPress={() => tick(p)}
              />
            ))}
          </List>
        </>
      ) : !typed ? <T c="muted" center>Type a name to add the first one.</T> : null}
      {typedHandle(typed) !== null ? (
        search.status === "done" && people.length === 0 ? <T c="muted" center>{`Nobody has the username ${typed}.`}</T> : null
      ) : typed.length > 1 ? (
        <List>
          <Row
            testID="add-new" icon={UserPlus} title={`Add "${typed}" as a new player`} disabled={stopped || making || looking || !m.online}
            note={!m.online ? "Needs internet" : looking ? "Looking for them first" : same.asking ? `${same.twin?.name} is there already. Tap again if this is somebody else.` : search.status === "failed" ? "Could not look for them. Only if they are new here." : people.length > 0 ? "Only if none of the people above is them" : `They join ${team.name}`}
            end={making || looking ? <ActivityIndicator color={colors.brand} /> : <View />} onPress={() => void make()}
          />
        </List>
      ) : null}
    </>
  );
}
