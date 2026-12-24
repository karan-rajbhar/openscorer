import { useQuery } from "@tanstack/react-query";
import type { Href } from "expo-router";
import { Plus } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { noteRuns } from "@/claims/kept";
import { requestIds } from "@/data/one-request";
import { useAct } from "@/data/use-act";
import { tellMade } from "@/data/use-making";
import { makeTeam } from "@/teams/make-team";
import { Crest } from "@/ui/avatar";
import { SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { getTeamsForClub, setTeamClub } from "~/app/clubs/club-teams";
import { useAuth } from "~/lib/auth";
import { distinctShortName, textHas } from "~/lib/utils";
import { candidateNote } from "./club";
import type { ViewProps } from "./club-sheet";

/** Not in the sheet: closed after a lost answer and opened again, it asks for the same team. */
const requests = requestIds();

/**
 * A team for the club: one there is, those that played its matches first, or
 * a new one by the name typed. It stays open, as a club has several.
 */
export function AddTeam({ d: { club, teams }, onClose }: ViewProps) {
  const colors = useColors();
  const uid = useAuth().user?.id;
  const { act, busy, what } = useAct();
  const [typed, setTyped] = useState("");
  const query = useQuery({
    queryKey: ["app", "teams-for-club", club.id],
    queryFn: async () => {
      const { teams, error } = await getTeamsForClub(club.id);
      if (error) throw new Error(error);
      return teams;
    },
  });
  const name = typed.trim().replace(/\s+/g, " ");
  const shown = (query.data ?? []).filter((t) => !name || textHas(t.name, name));
  const taken = [...teams, ...shown].some((t) => t.name.toLowerCase() === name.toLowerCase());
  const make = async () => {
    const request = `${club.id} ${name}`;
    let page = "";
    const here = await act(async () => {
      // "Riverside A" and "Riverside B" are not both RIV on a scoreboard.
      const made = await makeTeam({ name, short: distinctShortName(name, teams.map((t) => t.short_name)), clubId: club.id }, requests.of(request));
      if (made.redirect) {
        if (uid) noteRuns(uid);
        requests.done(request);
        page = made.redirect;
      }
      return made;
    }, undefined, "new");
    if (!page) return;
    if (!here) return void tellMade(`${name} is in the club`, page as Href);
    onClose();
    go(page);
  };
  const end = (of: string) => (what === of ? <ActivityIndicator color={colors.brand} /> : <Plus size={20} color={colors.onSoft} />);
  return (
    <>
      <SearchField value={typed} onChange={setTyped} placeholder="Team name" />
      {!query.data ? (
        loadState(query) === "loading" ? <Bone height={220} round={radius.lg} /> : <CouldNotLoad what="your teams" error={query.error} onRetry={() => void query.refetch()} />
      ) : shown.length ? (
        <>
          <T v="label" c="muted">Teams you could add</T>
          <List>
            {shown.slice(0, 40).map((t) => (
              <Row
                key={t.id}
                title={t.name}
                note={candidateNote(t)}
                lead={<Crest name={t.name} short={t.short_name} url={t.logo_url} size={36} />}
                end={t.canAdd ? end(t.id) : <View />}
                disabled={busy || !t.canAdd}
                onPress={() => void act(() => setTeamClub(t.id, club.id), `${t.name} is in the club`, t.id)}
              />
            ))}
          </List>
        </>
      ) : name ? null : <T c="muted" center>Type a name to make a team.</T>}
      {name ? <List><Row testID="make-team" title={`Make "${name}"`} note={taken ? "There is a team of this name already" : "A new team of the club"} end={end("new")} disabled={busy} onPress={() => void make()} /></List> : null}
    </>
  );
}
