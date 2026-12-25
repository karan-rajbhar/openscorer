import { Square, SquareCheck, UserPlus } from "lucide-react-native";
import { useCallback, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import type { AddOf } from "@/auction/setup/add-parts";
import { PasteRow, useLeftOut, usePaste } from "@/auction/setup/players-paste";
import { toast } from "@/bridge/toast";
import { requestIds } from "@/data/one-request";
import { useSending } from "@/data/use-sending";
import { newPlayerWords } from "@/scoring/words";
import { useSend } from "@/tournaments/send";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import type { SetupTeam } from "~/app/matches/create/match-setup";
import { addExistingPlayersQuick, createPlayerQuick } from "~/app/teams/actions";
import { intoTeam } from "~/lib/auction/into-team";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { noteMyPlayers } from "~/lib/my-players";
import { whyNotDone } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import { playerMatches, teammatesOf, typedHandle, typedPlayer } from "~/lib/player-search";
import { rememberPlayer } from "~/lib/recent-players";
import { playersWords, type Side } from "./setup";
import type { NewMatch } from "./use-new-match";
import { whoCanJoin, type Person } from "./who-can-join";

/** The same request sent again after no answer came is one player, not two. */
const requests = requestIds();

/** One for each side, there before it opens: a list of names pasted for one of them is not the other's. */
export const PlayersSheet = ({ m, open, side, onClose }: { m: NewMatch; open: boolean; side: Side; onClose: () => void }) =>
  ([1, 2] as const).map((n) => {
    const team = m.sides[n];
    return team ? <SideSheet key={`${n} ${team.id}`} m={m} team={team} other={m.sides[n === 1 ? 2 : 1]} open={open && side === n} onClose={onClose} /> : null;
  });

/** Who is in a side, and more of them in one go: ticked from the people you play with, typed, or a list of them pasted. All of it can wait. */
function SideSheet({ m, team, other, open, onClose }: { m: NewMatch; team: SetupTeam; other?: SetupTeam; open: boolean; onClose: () => void }) {
  const [ticked, setTicked] = useState<readonly Person[]>([]);
  const sends = useSend(squadOf(team));
  const { leftOut, went } = useLeftOut(open, sends.busy !== null);
  const [pasting, setPasting] = useState(false);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open && !sends.busy) setPasting(false);
  }
  // Not who is on the other side already: nobody plays for both.
  const mine = useMyPlayers(open ? m.uid : null).filter((p) => !other?.player_ids?.includes(p.id));
  const paste = usePaste({
    ...sends, went, clubId: m.club?.id ?? team.club_id, mine, people: team.players ?? [],
    into: intoTeam(team.id, (players) => {
      noteMyPlayers(players, team.name);
      m.joined(team.id, players);
    }),
  }, open, () => setPasting(false));
  const count = team.player_count ?? 0;
  const more = m.mayAddTo(team);
  const close = () => {
    setTicked([]);
    onClose();
  };
  if (pasting) return <Sheet open={open} tall={more} onClose={close} onBack={paste.back} title={paste.title} note={paste.note ?? team.name} footer={paste.footer}>{paste.body}</Sheet>;
  return (
    <Sheet
      open={open} tall={more} onClose={close} title={team.name}
      note={count ? `${playersWords(count)}. Others can join while you score.` : "Players can also join while you score."}
      footer={ticked.length > 0 ? <AddTicked m={m} team={team} ticked={ticked} onTicked={setTicked} went={went} onClose={close} /> : undefined}
    >
      {team.players?.length ? <T c="muted">{team.players.map((p) => p.name).join(", ")}</T> : null}
      {leftOut}
      {more ? <Joining m={m} team={team} other={other} ticked={ticked} onTicked={setTicked} waiting={paste.waiting} onPaste={() => setPasting(true)} /> : null}
    </Sheet>
  );
}

interface Ticking {
  m: NewMatch;
  team: SetupTeam;
  ticked: readonly Person[];
  onTicked: (people: readonly Person[]) => void;
}

/** What is being sent for a team's squad, by the button under the list and by the list. */
const squadOf = (team: SetupTeam) => `squad ${team.id}`;
const useSquad = (team: SetupTeam) => useSending(squadOf(team));

/** It goes with its sheet: an answer that comes later closes nothing. */
function AddTicked({ m, team, ticked, onTicked, went, onClose }: Ticking & Pick<AddOf, "went"> & { onClose: () => void }) {
  const { busy, there, once } = useSquad(team);
  const add = () => once("add", async () => {
    const { data, error } = await addExistingPlayersQuick(team.id, ticked.map((p) => p.id)).catch((e) => ({ data: null, error: whyNotDone(e) }));
    if (!data) return void toast.error(error ?? "They were not added. Try again.");
    m.joined(team.id, data.added.map((p) => ({ id: p.user_id, name: p.full_name })));
    went([], data.refused.map((r) => ({ id: r.user_id, name: ticked.find((p) => p.id === r.user_id)?.name ?? "A player", reason: r.reason })));
    if (data.refused.length) {
      if (there.current) onTicked([]);
    } else if (there.current) onClose();
    else toast.success(`${playersWords(data.added.length)} added to ${team.name}`);
  });
  return <Button testID="add-ticked" wide label={`Add ${playersWords(ticked.length)}`} busy={busy === "add"} disabled={busy !== null} onPress={() => void add()} />;
}

function Joining({ m, team, other, ticked, onTicked, waiting, onPaste }: Ticking & { other?: SetupTeam; waiting: number; onPaste: () => void }) {
  const colors = useColors();
  const [query, setQuery] = useState("");
  const { busy, there, once } = useSquad(team);
  const typed = typedPlayer(query);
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
  const make = () => once("make", async () => {
    if (!same.allow()) return;
    const request = `${team.id} ${typed}`;
    const { data, error } = await createPlayerQuick(team.id, typed, null, requests.of(request)).catch((e) => ({ data: null, error: whyNotDone(e) }));
    if (!data) return void toast.error(error ?? "The player was not added. Try again.");
    requests.done(request);
    const player = { id: data.user_id, name: data.full_name };
    rememberPlayer(player);
    noteMyPlayers([player], team.name);
    m.joined(team.id, [player]);
    setQuery("");
    if (!there.current) toast.success(`${player.name} is in ${team.name} now`);
  });
  const looking = search.status === "searching";
  return (
    <>
      {/* A side without anybody, and nobody to tick: typing is all one can do. */}
      <SearchField autoFocus={!people.length && !team.players?.length} value={query} onChange={setQuery} placeholder="Find or add a player" />
      {typed ? null : <List><PasteRow waiting={waiting} onPress={onPaste} /></List>}
      {inTeam.length > 0 ? <T v="small" c="muted">{`In the team already: ${inTeam.map((p) => p.name).join(", ")}`}</T> : null}
      {people.length > 0 ? (
        <>
          {typed ? null : <T v="label" c="muted">People you play with</T>}
          <List>
            {people.map((p) => (
              <Row
                key={p.id} testID={`tick-${p.name}`} title={p.name} note={p.note} chosen={isTicked(p.id)} disabled={busy !== null} lead={<Avatar name={p.name} url={p.photo} size={36} />}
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
            testID="add-new" icon={UserPlus} title={`Add "${typed}" as a new player`} disabled={busy !== null || looking || !m.online}
            note={!m.online ? "Needs internet" : newPlayerWords({ looking, twin: same.asking ? (same.twin?.name ?? null) : null, failed: search.status === "failed", others: people.length > 0, team: team.name })}
            end={busy === "make" || looking ? <ActivityIndicator color={colors.brand} /> : <View />} onPress={() => void make()}
          />
        </List>
      ) : null}
    </>
  );
}
