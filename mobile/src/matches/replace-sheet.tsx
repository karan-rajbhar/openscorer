import { useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Check } from "lucide-react-native";
import { useCallback, useState, type ReactNode } from "react";
import { useOnline } from "@/bridge/use-online";
import { requestIds } from "@/data/one-request";
import { useTeamViewer } from "@/data/team";
import { useAct } from "@/data/use-act";
import { PlayerPicker } from "@/scoring/player-picker";
import { NO_SIGNAL } from "@/scoring/words";
import { sendBallsFirst } from "@/sending/background";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { removeReplacedPlayer, replacePlayerInMatch } from "~/app/matches/mutations";
import { addExistingPlayerQuick, createPlayerQuick, removePlayerFromTeam } from "~/app/teams/actions";
import { useAuth } from "~/lib/auth";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import type { MatchPart } from "~/lib/match-players";
import type { Match, MatchTeam } from "~/lib/match-types";
import { getPendingCount } from "~/lib/offline-queue";
import { lookUpPlayers } from "~/lib/player-lookup";
import type { FoundPlayer } from "~/lib/player-search";
import { ownerOf } from "~/lib/queue-owner";
import { changeOf, figuresOf, HAS_PART, isReplaced, leftoverWords, NOT_SENT, waitingWords, whoRows, type Side } from "./replace";

interface Person { id: string; name: string }

/** What the sheet over the page asks, from the wrong player to the right one. */
export type Asked =
  | { at: "who"; part: MatchPart }
  | { at: "sure"; part: MatchPart; to: Person }
  /** Of who was recorded by mistake, once somebody else has their part. */
  | { at: "left"; part: MatchPart; to: Person; otherMatches: number }
  /** Out of a squad, for somebody who did not play. */
  | { at: "remove"; team: MatchTeam; player: Person };

interface Of<A> {
  match: Match;
  sides: readonly Side[];
  asked: A;
  /** To the next question, or away with the sheet: a late answer changes nothing once something else is asked. */
  turn: (next: Asked | null) => void;
}
type At<K extends Asked["at"]> = Of<Extract<Asked, { at: K }>>;

interface Shown { title: string; note?: string; tall?: boolean; body: ReactNode; back?: () => void }

function shownOf({ asked, ...p }: Of<Asked>, still: boolean): Shown {
  switch (asked.at) {
    case "who": return { title: "Who really played?", note: `Instead of ${asked.part.name}, ${figuresOf(asked.part)}`, tall: true, body: <Who {...p} asked={asked} /> };
    case "sure": {
      const { part, to } = asked;
      // The answer was lost on a weak signal, and what is there says that it is done.
      if (still && isReplaced(p.match, part.id, to.id)) return { title: `${part.name} is replaced with ${to.name}`, body: <Button wide label="Done" onPress={() => p.turn(null)} /> };
      return { title: `Replace ${part.name} with ${to.name}?`, body: <Sure {...p} asked={asked} />, back: () => p.turn({ at: "who", part }) };
    }
    case "left": return { ...leftoverWords(asked.part.name, asked.to.name, asked.part.teamName, asked.otherMatches), body: <Left {...p} asked={asked} /> };
    case "remove": return { title: `Remove ${asked.player.name} from ${asked.team.name}?`, note: `They leave ${asked.team.name}, for its other matches too. Their runs and wickets stay.`, body: <Remove {...p} asked={asked} /> };
  }
}

/** One sheet for all of it, as a phone will not open a second while the first closes. */
export function ReplaceSheet({ open, asked, onTurn, ...p }: Pick<Of<Asked>, "match" | "sides"> & { open: boolean; asked: Asked | null; onTurn: (from: Asked, next: Asked | null) => void }) {
  const { busy } = useAct();
  const turn = (next: Asked | null) => { if (asked) onTurn(asked, next); };
  const { body, back, ...shown }: Shown = asked ? shownOf({ ...p, asked, turn }, open && !busy) : { title: "", body: null };
  // What is under way goes on without the sheet: the next ball may not wait for it.
  return <Sheet {...shown} open={open} onClose={() => (back && !busy ? back() : turn(null))}>{body}</Sheet>;
}

function Who({ match, sides, asked: { part }, turn }: At<"who">) {
  const queries = useQueryClient();
  const { user } = useAuth();
  const { act, busy } = useAct();
  const mine = useMyPlayers(user?.id);
  const [requests] = useState(requestIds);
  const { team } = sides.find((s) => s.team.id === part.teamId)!;
  const rows = whoRows(sides, team.id, part.id);
  // In words, so that it stays the same from ball to ball: a search is not asked for again.
  const playing = sides.flatMap((s) => s.played.map((p) => p.id)).sort().join(" ");
  const describe = useCallback((p: FoundPlayer): FoundPlayer => (playing.split(" ").includes(p.id) ? { ...p, unavailable: HAS_PART } : p), [playing]);
  // A club's friendly may have no club of its own: its team's still counts.
  const clubId = match.club_id ?? team.club_id;
  const find = useCallback(async (query: string) => {
    const found = await lookUpPlayers(query, { clubId });
    return { ...found, players: found.players.map(describe) };
  }, [describe, clubId]);
  const onAdd = async (name: string, known?: string) => {
    let id: string | null = null;
    const added = await act(async () => {
      const { data, error } = known ? await addExistingPlayerQuick(team.id, known, match.id) : await createPlayerQuick(team.id, name, match.id, requests.of(name));
      if (error || !data) return { error: error ?? "The player could not be added" };
      requests.done(name);
      id = data.user_id;
      void queries.invalidateQueries({ queryKey: ["matchDetail", match.id] });
      return null;
    });
    return added ? id : null;
  };
  return (
    <>
      <PlayerPicker rows={rows} onPick={(id, name) => turn({ at: "sure", part, to: { id, name } })} joins={{ team: team.name, onAdd, find, mine, describe, busy }} />
      {rows.some((r) => r.disabledReason === HAS_PART) ? <T v="small" c="muted" center>If both played and only some balls are wrong, correct those balls one by one.</T> : null}
    </>
  );
}

function Sure({ match, sides, asked: { part, to }, turn }: At<"sure">) {
  const queries = useQueryClient();
  const online = useOnline();
  const { act, busy } = useAct();
  const manages = useTeamViewer(part.teamId)?.manages;
  // They may have scored on meanwhile.
  const now = sides.flatMap((s) => s.played).find((p) => p.id === part.id) ?? part;
  const waits = waitingWords(getPendingCount(match.id));
  const replace = () => act(async () => {
    const sent = await sendBallsFirst(match.id);
    if (sent !== "sent") return { error: NOT_SENT[sent] };
    try {
      const { error, leftover } = await replacePlayerInMatch(match.id, part.id, to.id);
      // The next ball is refused as long as the scoring page below names the wrong one.
      if (!error) await ownerOf(match.id)?.({ read: true });
      // Two of one person are put together in the squad, by who runs it.
      if (!error) turn(leftover && (leftover.otherMatches === 0 || manages) ? { at: "left", part, to, otherMatches: leftover.otherMatches } : null);
      return { error };
    } finally {
      // Without an answer too: it may be done all the same.
      void queries.invalidateQueries();
    }
  }, `${part.name} is replaced with ${to.name}`);
  return (
    <>
      <List>
        {changeOf(match, now, to.name).map((c) => <Row key={c.title} icon={c.is === "moves" ? ArrowRightLeft : Check} title={c.title} note={c.note} titleLines={0} noteLines={0} />)}
      </List>
      {waits ? <T v="small" c="muted" center>{waits}</T> : null}
      <Button testID="replace-player" wide label={online ? "Yes, replace them" : NO_SIGNAL} busy={busy} disabled={!online} onPress={() => void replace()} />
      <Button wide look="ghost" label="Choose someone else" disabled={busy} onPress={() => turn({ at: "who", part })} />
    </>
  );
}

/** Sends one more change, and has every page read again. */
function useThen(turn: Of<Asked>["turn"]) {
  const queries = useQueryClient();
  const { act, busy } = useAct();
  const send = (work: () => Promise<{ error?: string | null }>, done: string) => void act(async () => {
    const { error } = await work();
    if (!error) turn(null);
    void queries.invalidateQueries();
    return { error };
  }, done);
  return { busy, send };
}

function Left({ match, asked: { part, otherMatches }, turn }: At<"left">) {
  const { busy, send } = useThen(turn);
  return (
    <>
      {otherMatches > 0 ? <Button wide label="Open the squad" onPress={() => { turn(null); go(`/teams/${part.teamId}?tab=squad`); }} />
        : <Button testID="take-off-squad" wide label="Take them off" busy={busy} onPress={() => send(() => removeReplacedPlayer(match.id, part.teamId, part.id), `${part.name} is out of ${part.teamName}`)} />}
      <Button wide look="ghost" label={otherMatches > 0 ? "No, they are two people" : "Keep them"} disabled={busy} onPress={() => turn(null)} />
    </>
  );
}

function Remove({ asked: { team, player }, turn }: At<"remove">) {
  const { busy, send } = useThen(turn);
  return (
    <>
      <Button testID="remove-from-squad" wide look="danger" label="Remove" busy={busy} onPress={() => send(() => removePlayerFromTeam(team.id, player.id), `${player.name} is out of ${team.name}`)} />
      <Button wide look="ghost" label="Keep them" disabled={busy} onPress={() => turn(null)} />
    </>
  );
}
