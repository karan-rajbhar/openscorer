import { play } from "@/bridge/haptics";
import { Check, UserPlus } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Keyboard, View } from "react-native";
import { Avatar } from "@/ui/avatar";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import type { PickerRow } from "~/app/matches/[id]/score/components/player-rows";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import type { FoundPlayer, PlayerSearchResult } from "~/lib/player-search";
import { textHas } from "~/lib/utils";

interface PickerProps {
  rows: PickerRow[];
  chosen?: string | null;
  onPick?: (id: string) => void;
  /** Opens one of the squad, where nobody is being picked. */
  onOpen?: (id: string) => void;
  /** Adds someone to the squad (a new name, or a registered player) and gives their id. */
  onAdd: (name: string, existingId?: string) => Promise<string | null>;
  /** Once they are in; without it they are picked. */
  onAdded?: (name: string) => void;
  addDisabled: string | null;
  find: (query: string) => Promise<PlayerSearchResult>;
  /** The scorer's regulars, offered before anything is typed. */
  regulars: readonly FoundPlayer[];
  busy: boolean;
  /** Said where the list has nobody. */
  empty?: string;
}

/** The scorer's regulars, as people to pick. */
export const regularsOf = (s: Pick<LoadedScreen, "myPlayers" | "describePlayer">): FoundPlayer[] =>
  s.myPlayers.slice(0, 40).map((p) => s.describePlayer({ id: p.id, name: p.name, username: p.username, teams: p.latest }));

/**
 * The squad first, as one tap is usually enough. Someone missing is typed:
 * people already on OpenScorer come up before a new name is offered, so a
 * regular's figures stay with one person.
 */
export function PlayerPicker({ rows, chosen, onPick: picked, onOpen, onAdd, onAdded, addDisabled, find, regulars, busy, empty = "Nobody is in this squad yet. Type a name to add them." }: PickerProps) {
  const colors = useColors();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const typed = query.trim();
  const found = useFound(typed, find);
  const inSquad = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const shown = rows.filter((r) => !typed || textHas(r.name, typed) || textHas(r.username, typed.replace(/^@/, "")));
  const known = (typed ? found.players : regulars).filter((p) => !inSquad.has(p.id)).slice(0, typed ? 6 : 5);
  const onPick = (id: string) => {
    Keyboard.dismiss();
    picked?.(id);
  };
  const exact = shown.some((r) => r.name.toLowerCase() === typed.toLowerCase());

  const add = async (name: string, id?: string) => {
    setAdding(true);
    const added = await onAdd(name, id).finally(() => setAdding(false));
    if (!added) return;
    setQuery("");
    onPick(added);
    onAdded?.(name);
  };
  const stopped = busy || adding;
  return (
    <View style={{ gap: 12 }}>
      <SearchField value={query} onChange={setQuery} placeholder="Find or add a player" />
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
              onPress={onOpen ? () => onOpen(r.id) : picked && (() => { play("tick"); onPick(r.id); })}
            />
          ))}
        </List>
      )}
      {known.length > 0 && !addDisabled && (
        <>
          <T v="label" c="muted">{typed ? "On OpenScorer" : "Your regulars, not in this squad"}</T>
          <List>
            {known.map((p) => (
              <Row
                key={p.id}
                title={p.name}
                note={p.unavailable ?? (p.playedFor ? `Played for ${p.playedFor} in this match` : aboutPlayer(p))}
                lead={<Avatar name={p.name} url={p.photo} size={36} />}
                disabled={stopped || Boolean(p.unavailable)}
                end={<UserPlus size={20} color={colors.onSoft} />}
                onPress={() => void add(p.name, p.id)}
              />
            ))}
          </List>
        </>
      )}
      {found.looking && <ActivityIndicator color={colors.primary} />}
      {typed.length > 1 && !exact && (
        addDisabled ? <T v="small" c="muted">{addDisabled}</T> : (
          <List>
            <Row testID="add-new" title={`Add "${typed}" as a new player`} note={known.length ? "Only if none of the people above is them" : "They join this squad"} icon={UserPlus} end={adding ? <ActivityIndicator color={colors.primary} /> : <View />} disabled={stopped} onPress={() => void add(typed)} />
          </List>
        )
      )}
      {!typed && rows.length === 0 && <T c="muted" center>{empty}</T>}
    </View>
  );
}

const aboutPlayer = (p: FoundPlayer) =>
  [p.username ? `@${p.username}` : null, p.matches ? `${p.matches} ${p.matches === 1 ? "match" : "matches"}` : null, p.teams?.length ? p.teams.slice(0, 2).join(", ") : null].filter(Boolean).join(" · ") || "No matches yet";

function useFound(typed: string, find: PickerProps["find"]) {
  const [state, setState] = useState<{ for: string; players: FoundPlayer[] }>({ for: "", players: [] });
  useEffect(() => {
    if (typed.length < 2) return;
    let over = false;
    const timer = setTimeout(() => {
      find(typed).then(
        (r) => !over && setState({ for: typed, players: r.players }),
        () => !over && setState({ for: typed, players: [] }),
      );
    }, 250);
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [typed, find]);
  return typed.length < 2 ? { players: [], looking: false } : { players: state.players, looking: state.for !== typed };
}
