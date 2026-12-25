import { play } from "@/bridge/haptics";
import { Check, UserPlus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { ActivityIndicator, Keyboard, View } from "react-native";
import { FoundRow } from "@/teams/found-players";
import { Avatar } from "@/ui/avatar";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import type { PickerRow } from "~/app/matches/[id]/score/components/player-rows";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { useTakingLong } from "~/lib/hooks/useTakingLong";
import { noteMyPlayers, ownPlayersToAdd } from "~/lib/my-players";
import { foundPlayerHint, mayBeSpeltAs, playerMatches, SEARCH_MIN, SEARCH_WAIT_MS, SUGGESTIONS_SHOWN, typedHandle, typedPlayer, whyNotAddable, type FoundPlayer } from "~/lib/player-search";
import { recentPlayers, rememberPlayer } from "~/lib/recent-players";
import { newPlayerWords } from "./words";

/** What it takes to add somebody to one of the match's squads. */
export const joining = (s: LoadedScreen, side: "batting" | "bowling") => ({
  team: (side === "batting" ? s.battingTeam : s.bowlingTeam)?.name ?? "the squad",
  /** A new name, or a registered player: gives their id. */
  onAdd: s.createPickedPlayer(side),
  find: s.findPlayers,
  mine: s.myPlayers,
  describe: s.describePlayer,
  busy: s.isProcessing,
});

interface PickerProps {
  rows: PickerRow[];
  chosen?: string | null;
  onPick?: (id: string, name: string) => void;
  /** Opens one of the squad, where nobody is being picked. */
  onOpen?: (id: string) => void;
  joins: ReturnType<typeof joining>;
  /** Once they are in; without it they are picked. */
  onAdded?: (name: string) => void;
  /** Said where the list has nobody. */
  empty?: string;
  /** Comes up by itself where nobody is there to tap: typing is all one can do. */
  keyboard?: boolean;
}

/**
 * The squad first, as one tap is usually enough. Someone missing is typed:
 * the scorer's own players come up at once, also without a signal, then who
 * else is on OpenScorer, and only then a new name is offered, so a regular's
 * figures stay with one person.
 */
export function PlayerPicker({ rows, chosen, onPick: picked, onOpen, joins, onAdded, empty = "Nobody is in this squad yet. Type a name to add them.", keyboard }: PickerProps) {
  const { team, onAdd, find, mine, describe, busy } = joins;
  const colors = useColors();
  const [query, setQuery] = useState("");
  /** Who is being added: their id, or "new". */
  const [adding, setAdding] = useState<string | null>(null);
  const [recent] = useState(recentPlayers);
  const typed = typedPlayer(query);
  const handle = typedHandle(typed);

  const inSquad = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const own = useMemo(() => ownPlayersToAdd({ query: typed, teamName: team, mine, recent, exclude: inSquad, describe }), [typed, team, mine, recent, inSquad, describe]);
  const search = usePlayerSearch((handle ?? typed).length >= SEARCH_MIN ? typed : "", find);
  const others = search.players.filter((p) => !inSquad.has(p.id) && !own.some((o) => o.player.id === p.id)).slice(0, SUGGESTIONS_SHOWN);
  const people = [...own, ...others.map((player) => ({ player, hint: foundPlayerHint(player), blocked: whyNotAddable(player, team) }))];
  const squad = useMemo(() => rows.map((r): FoundPlayer => ({ id: r.id, name: r.name, username: r.username ?? null, teams: [team], unavailable: r.disabledReason ?? null })), [rows, team]);
  const same = useSameNameCheck(typed, people.map((p) => p.player), squad);
  const fits = (r: PickerRow) => playerMatches(typed, r) || mayBeSpeltAs(typed, r.name) || r.id === same.twin?.id || search.players.some((p) => p.id === r.id);
  const shown = typed ? rows.filter(fits) : rows;
  // Not for long: on a weak signal play waits for this player.
  const slow = useTakingLong(search.status === "searching", SEARCH_WAIT_MS, typed);
  const looking = search.status === "searching" && !slow;

  const pick = (id: string, name: string) => {
    Keyboard.dismiss();
    picked?.(id, name);
  };
  const add = async (name: string, known?: FoundPlayer) => {
    if (!known && !same.allow()) return;
    setAdding(known?.id ?? "new");
    const id = await onAdd(name, known?.id).finally(() => setAdding(null));
    if (!id) return;
    const player = { id, name, username: known?.username ?? null };
    rememberPlayer(player);
    noteMyPlayers([player], team);
    setQuery("");
    pick(id, name);
    onAdded?.(name);
  };
  const stopped = busy || adding !== null;
  const waits = <ActivityIndicator color={colors.primary} />;
  return (
    <View style={{ gap: 12 }}>
      <SearchField autoFocus={keyboard && people.length === 0 && rows.every((r) => r.disabledReason)} value={query} onChange={setQuery} placeholder="Find or add a player" />
      {shown.length > 0 && (
        <List>
          {shown.map((r) => (
            <Row
              key={r.id}
              testID={`pick-${r.name}`}
              title={[r.name, r.role].filter(Boolean).join(" ")}
              note={r.disabledReason ?? ([r.tag, r.detail, r.note].filter(Boolean).join(" · ") || null)}
              lead={<Avatar name={r.name} size={36} />}
              chosen={onOpen ? undefined : r.id === chosen}
              disabled={stopped || Boolean(r.disabledReason)}
              end={onOpen ? undefined : r.id === chosen ? <Check size={20} color={colors.onSoft} /> : <View />}
              onPress={onOpen ? () => onOpen(r.id) : picked && (() => { play("tick"); pick(r.id, r.name); })}
            />
          ))}
        </List>
      )}
      {people.length > 0 && (
        <>
          <T v="label" c="muted">{typed ? "Not in this squad yet" : "Your regulars, not in this squad"}</T>
          <List>
            {people.map(({ player: p, hint, blocked }) => (
              <FoundRow key={p.id} player={p} hint={hint} why={blocked} disabled={stopped} end={adding === p.id ? waits : <UserPlus size={20} color={colors.onSoft} />} onPress={() => void add(p.name, p)} />
            ))}
          </List>
        </>
      )}
      {handle !== null ? (
        search.status === "searching" ? waits : people.length + shown.length === 0 && search.status === "done" ? <T c="muted" center>{`Nobody has the username ${typed}.`}</T> : null
      ) : typed.length >= SEARCH_MIN ? (
        <List>
          <Row
            testID="add-new"
            title={`Add "${typed}" as a new player`}
            note={newPlayerWords({ looking, twin: same.asking ? (same.twin?.name ?? null) : null, failed: search.status !== "done", others: people.length + shown.length > 0, team })}
            icon={UserPlus}
            end={adding === "new" || looking ? waits : <View />}
            disabled={stopped || looking}
            onPress={() => void add(typed)}
          />
        </List>
      ) : null}
      {!typed && rows.length === 0 && <T c="muted" center>{empty}</T>}
    </View>
  );
}
