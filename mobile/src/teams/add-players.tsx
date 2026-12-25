import { Check, UserPlus } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import type { Shown } from "@/auction/setup/add-parts";
import { PasteRow, usePaste } from "@/auction/setup/players-paste";
import type { TeamPage } from "@/data/team";
import { useAct } from "@/data/use-act";
import { toast } from "@/bridge/toast";
import { useSend } from "@/tournaments/send";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { addExistingPlayersQuick, createPlayerQuick } from "~/app/teams/actions";
import { intoTeam } from "~/lib/auction/into-team";
import { useAuth } from "~/lib/auth";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { matchMyPlayers, myPlayerHint, noteMyPlayers } from "~/lib/my-players";
import { newActionId } from "~/lib/offline-queue";
import { lookUpPlayers } from "~/lib/player-lookup";
import { foundPlayerHint, SUGGESTIONS_SHOWN, typedHandle, typedPlayer, whyNotAddable, type FoundPlayer } from "~/lib/player-search";
import { FoundRow, SearchNote } from "./found-players";

const NOBODY: ReadonlyMap<string, FoundPlayer> = new Map();

/**
 * A squad filled in one go: one's regulars and whoever is found by name are
 * ticked and added together, somebody new is made from the name typed, and a
 * list of names is pasted (`usePaste`). It stays open from one to the next. A
 * hook, as the button stands in the sheet's foot and not with the list.
 */
export function useAddPlayers({ team, squad }: TeamPage, open: boolean): Shown {
  const colors = useColors();
  const { user } = useAuth();
  const { act, busy } = useAct();
  const sends = useSend();
  const [pasting, setPasting] = useState(false);
  const [typed, setTyped] = useState("");
  const [ticked, setTicked] = useState(NOBODY);
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    // Who is ticked stays: the sheet may have been pulled down by mistake.
    if (open) { setTyped(""); setAdded([]); if (!busy) setPasting(false); }
  }
  /** The same name asked for again, when no answer came, is the same new player. */
  const request = useRef({ name: "", id: "" });

  const name = typedPlayer(typed);
  const handle = typedHandle(name);
  const isWord = (handle ?? name).length > 1;
  const find = useCallback((q: string) => lookUpPlayers(q, team.club_id ? { clubId: team.club_id } : undefined), [team.club_id]);
  const search = usePlayerSearch(isWord ? name : "", find);
  const there = new Set([...squad.map((p) => p.user_id), ...added.map((p) => p.id)]);
  const yours = useMyPlayers(open ? user?.id : null);
  const regulars = matchMyPlayers(yours.filter((p) => !there.has(p.id)), name);
  const mine = new Set(regulars.map((p) => p.id));
  // Those in the squad first: seeing them there answers the question.
  const found = search.players
    .filter((p) => !mine.has(p.id))
    .map((p) => (there.has(p.id) ? { ...p, teams: [...(p.teams ?? []), team.name] } : p))
    .sort((a, b) => Number(there.has(b.id)) - Number(there.has(a.id)));
  const twins = useSameNameCheck(name, [...(name ? regulars.map((p) => ({ id: p.id, name: p.name, username: p.username })) : []), ...found]);

  const tick = (p: FoundPlayer) => {
    const next = new Map(ticked);
    if (!next.delete(p.id)) next.set(p.id, p);
    setTicked(next);
    setTyped("");
  };
  const joined = (players: { id: string; name: string }[]) => {
    noteMyPlayers(players, team.name);
    setAdded((before) => [...before, ...players]);
  };
  const paste = usePaste({
    ...sends, clubId: team.club_id, mine: yours, into: intoTeam(team.id, joined), reads: true,
    people: [
      ...squad.flatMap((p): FoundPlayer[] => (p.user ? [{ id: p.user_id, name: p.user.full_name, username: p.user.username, photo: p.user.avatar_url }] : [])),
      ...added.filter((p) => squad.every((s) => s.user_id !== p.id)),
    ],
  }, open, () => setPasting(false));
  const addTicked = () => act(async () => {
    const { data, error } = await addExistingPlayersQuick(team.id, [...ticked.keys()]);
    if (error || !data) return { error: error ?? "The players could not be added" };
    joined(data.added.map((p) => ({ id: p.user_id, name: p.full_name })));
    setTicked(NOBODY);
    const { refused } = data;
    if (refused.length) toast.error(`${refused.map((r) => ticked.get(r.user_id)?.name ?? "A player").join(", ")} could not be added: ${refused[0]!.reason}`);
    return null;
  });
  const addNew = () => act(async () => {
    if (request.current.name !== name) request.current = { name, id: newActionId() };
    const { data, error } = await createPlayerQuick(team.id, name, null, request.current.id);
    if (error || !data) return { error: error ?? "The player could not be added" };
    request.current = { name: "", id: "" };
    joined([{ id: data.user_id, name }]);
    setTyped("");
    return null;
  });

  const mark = (id: string) => {
    const on = ticked.has(id);
    return (
      <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: on ? 0 : 2, borderColor: colors.input, backgroundColor: on ? colors.primary : undefined }}>
        {on ? <Check size={16} color={colors.onPrimary} /> : null}
      </View>
    );
  };
  const row = (p: FoundPlayer, hint: string) => <FoundRow key={p.id} player={p} hint={hint} why={whyNotAddable(p, team.name)} chosen={ticked.has(p.id)} disabled={busy} end={mark(p.id)} onPress={() => tick(p)} />;
  // Ticked by a search, and not one of the regulars: still in sight once the search is over.
  const others = name ? [] : [...ticked.values()].filter((p) => !mine.has(p.id));
  const twin = twins.asking ? twins.twin : null;
  const body = (
    <>
      {/* With nobody to tick, typing is all one can do. Not again over a squad just filled. */}
      <SearchField autoFocus={!others.length && !regulars.length && !added.length} value={typed} onChange={setTyped} placeholder="Name or @username" />
      {added.length ? <T v="small" c="success" accessibilityLiveRegion="polite">{`Added: ${added.map((p) => p.name).join(", ")}`}</T> : null}
      {name ? null : <List><PasteRow waiting={paste.waiting} onPress={() => setPasting(true)} /></List>}
      {others.length || regulars.length ? (
        <>
          <T v="label" c="muted">Your players</T>
          <List>
            {others.map((p) => row(p, foundPlayerHint(p)))}
            {regulars.map((p) => row({ id: p.id, name: p.name, username: p.username }, myPlayerHint(p)))}
          </List>
        </>
      ) : name ? null : <T c="muted" center>Type a name. Who is not on OpenScorer yet is added by it too.</T>}
      {found.length ? (
        <>
          <T v="label" c="muted">On OpenScorer</T>
          <List>{found.slice(0, SUGGESTIONS_SHOWN).map((p) => row(p, foundPlayerHint(p)))}</List>
        </>
      ) : null}
      {isWord ? <SearchNote search={{ ...search, more: search.more || found.length > SUGGESTIONS_SHOWN }} typed={name} found={found.length + regulars.length} /> : null}
      {/* Only once the search has answered: who is there already is ticked, not made a second time. */}
      {!isWord || handle !== null || search.status === "searching" ? null : twin ? (
        <Card style={{ padding: 16, gap: 10 }}>
          <T v="strong">{`Is this ${twin.name}?`}</T>
          <T v="small" c="muted">{there.has(twin.id) ? `${twin.name} is in the squad already. The same person twice splits their runs and wickets.` : `${twin.name} is on OpenScorer already (${foundPlayerHint(twin)}). The same person twice splits their runs and wickets.`}</T>
          <Button testID="same-player" wide label={`Yes, it is ${twin.name}`} disabled={busy} onPress={() => (there.has(twin.id) || ticked.has(twin.id) ? setTyped("") : tick(twin))} />
          <Button testID="other-player" wide look="outline" label="No, somebody else" busy={busy} onPress={() => void addNew()} />
        </Card>
      ) : (
        <List>
          <Row
            testID="new-player" icon={UserPlus} title={`Add "${name}" as a new player`} note={found.length + regulars.length ? "Only if none of the people above is them" : null}
            end={busy ? <ActivityIndicator color={colors.brand} /> : <View />} disabled={busy} onPress={() => { if (twins.allow()) void addNew(); }}
          />
        </List>
      )}
    </>
  );
  const footer = ticked.size ? <Button testID="add-ticked" wide label={`Add ${ticked.size} ${ticked.size === 1 ? "player" : "players"}`} busy={busy} onPress={() => void addTicked()} /> : undefined;
  return pasting ? paste : { title: "Add players", body, footer };
}
