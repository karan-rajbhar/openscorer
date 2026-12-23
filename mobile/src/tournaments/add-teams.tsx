import { Plus } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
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
import { useRegistrableTeams, useViewerQuery, type TournamentPage } from "@/data/tournament";
import { useSend } from "./send";
import { matchesOf } from "./table";

/**
 * Teams put in one after the other: an organiser's are in at once, anyone
 * else's wait for the organiser. One put in by mistake is tapped again.
 */
export function AddTeamsView({ d, viewer }: { d: TournamentPage; viewer: TournamentViewer }) {
  const colors = useColors();
  const { id } = d.tournament;
  const { busy, send } = useSend();
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const own = useViewerQuery(id);
  const found = useRegistrableTeams(id, viewer.organiser);
  const asked = viewer.organiser ? found : own;
  const state = loadState(asked);
  const teams = viewer.organiser ? (found.data ?? []) : viewer.teams;
  const entries = new Map(d.entries.map((e) => [e.team_id, e]));
  const shown = teams.filter((t) => !typed || textHas(t.name, typed.toLowerCase()));
  const done = (name: string, status?: string) => {
    setQuery("");
    toast.success(status === "pending" ? `${name}: the organiser is asked` : `${name} is in`);
  };
  const make = () => {
    const taken = [...d.entries.map((e) => e.team?.short_name), ...teams.map((t) => t.short_name)];
    void send("new", () => createTournamentTeam(id, typed, distinctShortName(typed, taken)), (res) => done(typed, res.status));
  };
  /** What a tap does to a team, and how it says so. No `tap`: there is nothing left to do. */
  const stateOf = (t: TournamentViewer["teams"][number]): { note: string; mark: "plus" | "In" | "Asked"; tap?: () => void } => {
    const entry = entries.get(t.id);
    const decide = (status: "confirmed" | "rejected", then: () => void) => () => void send(t.id, () => updateRegistrationStatus(entry!.id, id, status), then);
    const players = t.players ? `${t.players} ${t.players === 1 ? "player" : "players"}` : "No players yet";
    if (entry?.status === "pending") {
      return viewer.organiser ? { note: "It asked to play. Tap to accept", mark: "Asked", tap: decide("confirmed", () => done(t.name)) } : { note: "The organiser confirms it", mark: "Asked" };
    }
    if (entry?.status === "confirmed") {
      return viewer.organiser && !matchesOf(t.id, d.matches).length
        ? { note: "Tap again to take it out", mark: "In", tap: decide("rejected", () => toast.success(`${t.name} is out again`)) }
        : { note: players, mark: "In" };
    }
    return { note: players, mark: "plus", tap: () => void send(t.id, () => registerTeamForTournament(id, t.id), (res) => done(t.name, "status" in res ? res.status : undefined)) };
  };
  return (
    <>
      <SearchField value={query} onChange={setQuery} placeholder="Find a team, or type a new one" />
      {typed.length > 1 && !shown.some((t) => t.name.toLowerCase() === typed.toLowerCase()) ? (
        <List><Row testID="make-team" icon={Plus} title={`Make a new team "${typed}"`} note="Its players can come later" disabled={busy !== null} end={busy === "new" ? <ActivityIndicator color={colors.brand} /> : <View />} onPress={make} /></List>
      ) : null}
      {state === "loading" ? <ActivityIndicator color={colors.brand} />
        : state === "failed" ? <CouldNotLoad what="your teams" error={asked.error} onRetry={() => void asked.refetch()} />
        : !typed && teams.length === 0 ? <T c="muted" center>You run no teams yet. Type a name above to make one.</T> : null}
      {shown.length > 0 ? (
        <List>
          {shown.map((t) => {
            const { note, mark, tap } = stateOf(t);
            return (
              <Row
                key={t.id} testID={`add-${t.name}`} title={t.name} note={note} onPress={tap}
                lead={<Crest name={t.name} short={t.short_name} size={36} />}
                end={busy === t.id ? <ActivityIndicator color={colors.brand} /> : mark === "plus" ? <Plus size={20} color={colors.onSoft} /> : <View><Chip label={mark} tone={mark === "In" ? "good" : "neutral"} /></View>}
              />
            );
          })}
        </List>
      ) : null}
      {viewer.organiser ? <T v="small" c="muted">A team someone else runs? Share the tournament: its captain asks, you accept.</T> : null}
    </>
  );
}
