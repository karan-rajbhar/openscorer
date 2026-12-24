import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { requestIds } from "@/data/one-request";
import { Crest } from "@/ui/avatar";
import { Chip } from "@/ui/chip";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { createTournamentTeam, registerTeamForTournament, updateRegistrationStatus } from "~/app/tournaments/actions";
import type { TournamentViewer } from "~/app/tournaments/viewer";
import { distinctShortName, textHas } from "~/lib/utils";
import { tournamentKey, useRegistrableTeams, useViewerQuery, type TournamentPage } from "@/data/tournament";
import { inTurn } from "./in-turn";
import { withEntry } from "./page";
import { readAgain, useSend } from "./send";
import { matchesOf } from "./table";

type Team = TournamentViewer["teams"][number];

/** Outside the sheet: closed and opened again, it asks for the same new team and not for a second one. */
const requests = requestIds();

interface ChoiceOf {
  team: Team;
  d: TournamentPage;
  organiser: boolean;
  later: <A>(action: () => Promise<A>) => Promise<A>;
  onDone: (team: Team, status?: string, entryId?: string) => void;
}

/** A team, and what a tap does to it. It sends by itself: the next can be tapped while this one is on its way. */
function Choice({ team: t, d, organiser, later, onDone }: ChoiceOf) {
  const colors = useColors();
  const { id } = d.tournament;
  const { busy, send } = useSend(`${id} ${t.id}`);
  const entry = d.entries.find((e) => e.team_id === t.id);
  const decide = (status: "confirmed" | "rejected") => () => void send(status, () => later(() => updateRegistrationStatus(entry!.id, id, status)), () => onDone(t, status, entry!.id), true);
  const putIn = () => void send("in", () => later(() => registerTeamForTournament(id, t.id)), (res) => "status" in res && onDone(t, res.status, res.entryId), true);
  const players = t.players ? `${t.players} ${t.players === 1 ? "player" : "players"}` : "No players yet";
  /** How it says so. No `tap`: there is nothing left to do. */
  const says = (): { note: string; mark: "plus" | "In" | "Asked"; tap?: () => void } => {
    if (entry?.status === "pending") return organiser ? { note: "It asked to play. Tap to accept", mark: "Asked", tap: decide("confirmed") } : { note: "The organiser confirms it", mark: "Asked" };
    if (entry?.status === "confirmed") return organiser && !matchesOf(t.id, d.matches).length ? { note: "Tap again to take it out", mark: "In", tap: decide("rejected") } : { note: players, mark: "In" };
    return { note: players, mark: "plus", tap: putIn };
  };
  const { note, mark, tap } = says();
  return (
    <Row
      testID={`add-${t.name}`} title={t.name} note={note} onPress={tap}
      lead={<Crest name={t.name} short={t.short_name} size={36} />}
      end={busy ? <ActivityIndicator color={colors.brand} /> : mark === "plus" ? <Plus size={20} color={colors.onSoft} /> : <View><Chip label={mark} tone={mark === "In" ? "good" : "neutral"} /></View>}
    />
  );
}

/**
 * Teams put in one after the other: an organiser's are in at once, anyone
 * else's wait for the organiser. One put in by mistake is tapped again.
 */
export function AddTeamsView({ d, viewer }: { d: TournamentPage; viewer: TournamentViewer }) {
  const colors = useColors();
  const { id } = d.tournament;
  const queries = useQueryClient();
  const { busy, send } = useSend(`${id} new`);
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const own = useViewerQuery(id);
  const found = useRegistrableTeams(id, viewer.organiser);
  const asked = viewer.organiser ? found : own;
  const state = loadState(asked);
  /** Made here: in the list before it is read again. */
  const [made, setMade] = useState<Team[]>([]);
  const known = viewer.organiser ? (found.data ?? []) : viewer.teams;
  const teams = [...made.filter((m) => !known.some((t) => t.id === m.id)), ...known];
  const shown = teams.filter((t) => !typed || textHas(t.name, typed.toLowerCase()));
  // The pages are read again once: when the sheet closes, and all that was tapped is done.
  const tapped = useRef(false);
  useEffect(() => () => {
    if (tapped.current) void inTurn(async () => void readAgain(queries));
  }, [queries]);
  const later = <A,>(action: () => Promise<A>): Promise<A> => {
    tapped.current = true;
    return inTurn(action);
  };
  const done = (team: Team, status = "confirmed", entryId?: string) => {
    if (entryId) queries.setQueryData<TournamentPage | null>(tournamentKey(id), (page) => page && withEntry(page, team, { id: entryId, status }));
    // A server older than the app does not say which entry it is.
    else void readAgain(queries);
    // Not what was typed since.
    if (status !== "rejected") setQuery((now) => (now === query ? "" : now));
    toast.success(status === "pending" ? `${team.name}: the organiser is asked` : `${team.name} is ${status === "rejected" ? "out again" : "in"}`);
  };
  const make = () => {
    const taken = [...d.entries.map((e) => e.team?.short_name), ...teams.map((t) => t.short_name)];
    const what = `${id} ${typed}`;
    void send("new", () => later(() => createTournamentTeam(id, typed, distinctShortName(typed, taken), requests.of(what))), ({ team, status, entryId }) => {
      requests.done(what);
      const fresh = { ...team!, players: 0 };
      setMade((all) => [...all, fresh]);
      done(fresh, status, entryId);
    }, true);
  };
  return (
    <>
      <SearchField value={query} onChange={setQuery} placeholder="Find a team, or type a new one" />
      {typed.length > 1 && !shown.some((t) => t.name.toLowerCase() === typed.toLowerCase()) ? (
        <List><Row testID="make-team" icon={Plus} title={`Make a new team "${typed}"`} note="Its players can come later" disabled={busy !== null} end={busy ? <ActivityIndicator color={colors.brand} /> : <View />} onPress={make} /></List>
      ) : null}
      {state === "loading" ? <ActivityIndicator color={colors.brand} />
        : state === "failed" ? <CouldNotLoad what="your teams" error={asked.error} onRetry={() => void asked.refetch()} />
        : !typed && teams.length === 0 ? <T c="muted" center>You run no teams yet. Type a name above to make one.</T> : null}
      {shown.length > 0 ? <List>{shown.map((t) => <Choice key={t.id} team={t} d={d} organiser={viewer.organiser} later={later} onDone={done} />)}</List> : null}
      {viewer.organiser ? <T v="small" c="muted">A team someone else runs? Share the tournament: its captain asks, you accept.</T> : null}
    </>
  );
}
