import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { compareTwo } from "@/data/team";
import { useAct } from "@/data/use-act";
import { Button } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { List } from "@/ui/list";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { mergePlayerInto } from "~/app/teams/actions";
import { usePlayerSearch } from "~/lib/hooks/usePlayerSearch";
import { foundPlayerHint, typedHandle } from "~/lib/player-search";
import { FoundRow, SearchNote } from "./found-players";
import { mergeWords } from "./team";
import type { ViewProps } from "./team-sheet";

export interface Person { id: string; name: string }

interface MergeProps extends ViewProps {
  /** Added by name, and perhaps somebody who is here already: this profile goes. */
  from: Person;
}

/** Begins with their own name: the real one usually shares it. */
export function FindKeeper({ from, onView }: MergeProps) {
  const [typed, setTyped] = useState(from.name);
  const name = typed.trim().replace(/\s+/g, " ");
  const isWord = (typedHandle(name) ?? name).length > 1;
  const search = usePlayerSearch(isWord ? name : "");
  const found = search.players.filter((p) => p.id !== from.id);
  return (
    <>
      <SearchField value={typed} onChange={setTyped} placeholder="Name or @username" />
      {found.length ? <List>{found.slice(0, 20).map((p) => <FoundRow key={p.id} player={p} hint={foundPlayerHint(p)} end={<View />} onPress={() => onView({ at: "merge", from, to: { id: p.id, name: p.name } })} />)}</List> : null}
      {isWord ? <SearchNote search={search} typed={name} found={found.length} besides={found.length < search.players.length} /> : null}
    </>
  );
}

/** What it would do, before it is done. `onApart`: the app only thought so, and they may well be two. */
export function MergePlayers({ d: { team }, from, to, onApart, onView, onClose }: MergeProps & { to: Person; onApart?: () => void }) {
  const { act, busy } = useAct();
  /** How many matches so far; null before it begins, and once it failed. */
  const [moved, setMoved] = useState<number | null>(null);
  const query = useQuery({
    queryKey: ["app", "merge", team.id, from.id, to.id],
    queryFn: () => compareTwo(team.id, from.id, to.id),
    // Under way there is less and less to compare, and once it is done nobody.
    enabled: moved === null && !busy,
    retry: false,
  });
  // Each call moves some matches. One that fails leaves every match whole, and asked again it goes on from there.
  const merge = () => {
    setMoved(0);
    void act(async () => {
      for (;;) {
        const { data, error } = await mergePlayerInto(team.id, from.id, to.id);
        if (error || !data) return { error: error ?? "They could not be put together" };
        setMoved((n) => (n ?? 0) + data.moved);
        if (data.done) return null;
      }
    }, `${from.name} and ${to.name} are one now`).then((done) => (done ? onClose() : setMoved(null)));
  };
  const said = query.data && mergeWords(from.name, to.name, query.data);
  return (
    <>
      {said ? <T>{said.words}</T> : query.isError ? <CouldNotLoad what="the two players" error={query.error} onRetry={() => void query.refetch()} /> : <Bone height={120} />}
      {said?.can ? <Button testID="merge-players" wide look="danger" label="Yes, put them together" busy={busy} onPress={merge} /> : null}
      {busy && moved ? <T v="small" c="muted" center accessibilityLiveRegion="polite">{`${moved} ${moved === 1 ? "match" : "matches"} so far`}</T> : null}
      {onApart ? <Button testID="two-people" wide look="outline" label="No, they are two people" disabled={busy} onPress={() => { onApart(); onClose(); }} /> : <Button wide look="ghost" label="Choose someone else" disabled={busy} onPress={() => onView({ at: "merge", from })} />}
    </>
  );
}
