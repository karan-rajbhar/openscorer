import { Redirect, router, useLocalSearchParams } from "expo-router";
import { Check, Plus } from "lucide-react-native";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/bridge/toast";
import { Tiles } from "@/scoring/ball-sheets";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Field, SearchField, type FieldRef } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { Press } from "@/ui/press";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { defaultTitle, formatForOvers, LIMITS, teamGroups, tournamentRules, type SetupTeam } from "~/app/matches/create/match-setup";
import { createMatch } from "~/app/matches/mutations";
import { createTeamQuick } from "~/app/teams/actions";
import { useTournamentTeam } from "~/components/teams/use-tournament-team";
import { useAuth } from "~/lib/auth";
import { useMatchWizardDataQuery, useMatchWizardScopeQuery, useTournamentRegistrationsQuery } from "~/lib/hooks/useMatchQueries";
import { textHas } from "~/lib/utils";

const OVERS = [5, 6, 8, 10, 12, 15, 20, 50].map((value) => ({ value, label: String(value) }));

/**
 * Two teams and the overs: that is a match. The rest can wait. Opened from a
 * tournament (`?tournamentId=`), it is made for that, by the site's own rules
 * (`match-setup.ts`).
 */
export default function NewMatch() {
  const { user, loading } = useAuth();
  const queries = useQueryClient();
  const wizard = useMatchWizardDataQuery(user?.id);
  const { tournamentId = "" } = useLocalSearchParams<{ tournamentId?: string }>();
  const entered = useTournamentRegistrationsQuery(tournamentId);
  // A tournament's teams are known by name once it is known which they are.
  const scope = useMatchWizardScopeQuery({ tournamentId: entered.data && tournamentId, tournamentTeamIds: [...(entered.data ?? [])] });
  const tournament = scope.data?.tournaments.find((t) => t.id === tournamentId);
  const rules = tournament ? tournamentRules(tournament) : {};
  const isTest = rules.format === "Test";
  const [side, setSide] = useState<1 | 2 | null>(null);
  const [made, setMade] = useState<SetupTeam[]>([]);
  const [ids, setIds] = useState<{ 1: string | null; 2: string | null }>({ 1: null, 2: null });
  const [overs, setOvers] = useState<number | null>(null);
  const [other, setOther] = useState("");
  const [venue, setVenue] = useState("");
  const [wickets, setWickets] = useState("10");
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ruled, setRuled] = useState(false);
  const venueField = useRef<FieldRef>(null);
  const wicketsField = useRef<FieldRef>(null);
  if (tournament && !ruled) {
    setRuled(true);
    if (rules.overs) {
      const tile = OVERS.some((o) => o.value === rules.overs);
      setOvers(tile ? rules.overs : null);
      setOther(tile ? "" : String(rules.overs));
    }
    if (rules.wickets) setWickets(String(rules.wickets));
  }
  const teams = useMemo(() => {
    const known = new Map([...made, ...(wizard.data?.teams ?? []), ...(scope.data?.teams ?? [])].map((t) => [t.id, t as SetupTeam]));
    return [...known.values()];
  }, [made, wizard.data, scope.data]);
  const team = (n: 1 | 2) => teams.find((t) => t.id === ids[n]);
  const clubAdminIds = new Set(wizard.data?.clubAdminIds ?? []);
  const isOrganizer = Boolean(tournament && (tournament.created_by === user?.id || (tournament.club_id && clubAdminIds.has(tournament.club_id))));
  // A team made here for a tournament was entered in it as it was made.
  const inTournament = new Set([...(entered.data ?? []), ...made.map((t) => t.id)]);
  const groups = teamGroups({
    teams, userId: user?.id ?? "", playerTeamIds: wizard.data?.playerTeamIds ?? [], clubAdminIds,
    tournamentId, clubId: "", tournamentTeamIds: inTournament, isTournamentOrganizer: isOrganizer,
  });
  const choices = (n: 1 | 2) =>
    (n === 1 ? groups.team1 : groups.team2).flatMap((g) => g.teams).filter((t) => !tournamentId || inTournament.has(t.id));
  const makeTournamentTeam = useTournamentTeam();
  const makeTeam = async (name: string): Promise<{ team: SetupTeam | null; error: string | null }> => {
    if (tournamentId) {
      const res = await makeTournamentTeam(tournamentId, name, "");
      // Here it is known already; the next page to ask reads it.
      void queries.invalidateQueries({ queryKey: ["tournamentRegistrations"], refetchType: "none" });
      return res;
    }
    const res = await createTeamQuick(name);
    return { team: res.data, error: res.error };
  };

  if (!loading && !user) return <Redirect href="/sign-in" />;
  const n = overs ?? Number(other);
  const missing = !ids[1] ? "Choose the first team"
    : !ids[2] ? "Choose the second team"
    : !isTest && !(Number.isInteger(n) && n >= LIMITS.overs.min && n <= LIMITS.overs.max) ? "Choose the overs"
    : !(Number.isInteger(Number(wickets)) && Number(wickets) >= LIMITS.wickets.min && Number(wickets) <= LIMITS.wickets.max) ? "Wickets: 1 to 15"
    : null;
  const create = async () => {
    if (missing || !ids[1] || !ids[2]) return;
    setSaving(true);
    const res = await createMatch({
      title: defaultTitle(team(1), team(2)),
      matchFormat: isTest ? "Test" : formatForOvers(n),
      oversPerInnings: isTest ? null : n,
      days: rules.days,
      wicketsPerInnings: Number(wickets),
      team1Id: ids[1],
      team2Id: ids[2],
      venue: venue.trim() || undefined,
      scheduledAt: new Date().toISOString(),
      tournamentId: tournamentId || undefined,
    }).catch(() => ({ data: null, error: "The match was not made. Check your connection and try again." }));
    setSaving(false);
    const id = (res.data as { id?: string } | null)?.id;
    if (res.error || !id) {
      toast.error(res.error ?? "The match was not made. Try again.");
      return;
    }
    void queries.invalidateQueries({ queryKey: ["matches"] });
    // The tournament's page behind this one lists it too.
    if (tournamentId) void queries.invalidateQueries({ queryKey: ["app"] });
    router.replace(`/matches/${id}/score`);
  };
  return (
    <Screen>
      {tournament ? <T v="small" c="muted">For {tournament.name}</T> : null}
      <T v="strong">Who is playing?</T>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Side n={1} team={team(1)} onPress={() => setSide(1)} />
        <Side n={2} team={team(2)} onPress={() => setSide(2)} />
      </View>
      {isTest ? <T c="muted">{`A Test: two innings a side, over ${rules.days} ${rules.days === 1 ? "day" : "days"}.`}</T> : (
        <>
          <T v="strong">Overs a side</T>
          <Tiles across={4} items={OVERS} value={overs} onChange={(v) => { setOvers(v); setOther(""); }} />
          <Field label="Another number" value={other} onChangeText={(v) => { setOther(v.replace(/\D/g, "")); setOvers(null); }} keyboardType="number-pad" maxLength={2} placeholder="7" returnKeyType={more ? "next" : "done"} submitBehavior={more ? "submit" : "blurAndSubmit"} onSubmitEditing={() => venueField.current?.focus()} />
        </>
      )}
      {more ? (
        <>
          <Field ref={venueField} label="Ground" value={venue} onChangeText={setVenue} placeholder="Where you play" maxLength={120} autoCapitalize="words" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => wicketsField.current?.focus()} />
          <Field ref={wicketsField} label="Wickets a side" value={wickets} onChangeText={(v) => setWickets(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={2} returnKeyType="done" />
        </>
      ) : <Button look="ghost" label="Ground and wickets" onPress={() => setMore(true)} />}
      <Button testID="create-match" wide label={missing ?? "Start the match"} disabled={Boolean(missing)} busy={saving} onPress={() => void create()} />
      <TeamSheet
        open={side !== null}
        title={side === 2 ? "Second team" : "First team"}
        teams={choices(side === 1 ? 1 : 2)}
        loading={wizard.isLoading || entered.isLoading || scope.isLoading}
        // Into a tournament a new team comes only on its organiser's word.
        make={!tournamentId || isOrganizer ? makeTeam : null}
        none={entered.isError || scope.isError ? "The teams could not be loaded. Check your connection, then open this page again."
          : !tournamentId ? "You have no teams yet. Type a name above to make one."
          : isOrganizer ? "No team has joined yet. Type a name above to make one."
          : "None of your teams plays in this tournament. Its organiser can start a match."}
        taken={side ? ids[side === 1 ? 2 : 1] : null}
        chosen={side ? ids[side] : null}
        onClose={() => setSide(null)}
        onMade={(t) => setMade((all) => [{ ...t, created_by: user?.id }, ...all])}
        onPick={(id) => {
          if (!side) return;
          const next = { ...ids, [side]: id };
          setIds(next);
          // The other side is what comes next.
          setSide(side === 1 && !next[2] ? 2 : null);
        }}
      />
    </Screen>
  );
}

function Side({ n, team, onPress }: { n: 1 | 2; team?: SetupTeam; onPress: () => void }) {
  const colors = useColors();
  return (
    <View style={{ flex: 1 }}>
      <Card style={{ borderWidth: team ? 0 : 1.5, borderStyle: "dashed", borderColor: colors.input }}>
        <Press testID={`side-${n}`} onPress={onPress} accessibilityLabel={team ? `${team.name}. Change` : `Choose team ${n}`} style={{ borderRadius: radius.lg }}>
          <View style={{ minHeight: 132, alignItems: "center", justifyContent: "center", gap: 10, padding: 12 }}>
            {team ? <Crest name={team.name} short={team.short_name} size={52} /> : <Plus size={28} color={colors.onSoft} />}
            <T v="label" center numberOfLines={2} c={team ? "foreground" : "onSoft"}>{team?.name ?? (n === 1 ? "First team" : "Second team")}</T>
          </View>
        </Press>
      </Card>
    </View>
  );
}

function TeamSheet({ open, title, teams, loading, make, none, taken, chosen, onClose, onPick, onMade }: {
  open: boolean; title: string; teams: SetupTeam[]; loading: boolean; make: ((name: string) => Promise<{ team: SetupTeam | null; error: string | null }>) | null; none: string; taken: string | null; chosen: string | null; onClose: () => void; onPick: (id: string) => void; onMade: (t: SetupTeam) => void;
}) {
  const colors = useColors();
  const [query, setQuery] = useState("");
  const [making, setMaking] = useState(false);
  const typed = query.trim();
  const shown = teams.filter((t) => !typed || textHas(t.name, typed)).slice(0, 40);
  const pick = (id: string) => {
    setQuery("");
    onPick(id);
  };
  const makeIt = async () => {
    if (!make) return;
    setMaking(true);
    const { team, error } = await make(typed).catch(() => ({ team: null, error: "The team was not made. Check your connection." }));
    setMaking(false);
    if (error || !team) {
      toast.error(error ?? "The team was not made.");
      return;
    }
    onMade(team);
    pick(team.id);
  };
  return (
    <Sheet open={open} tall onClose={onClose} title={title}>
      <SearchField value={query} onChange={setQuery} placeholder={make ? "Find a team, or type a new one" : "Find a team"} />
      {loading && <ActivityIndicator color={colors.brand} />}
      {!loading && !typed && teams.length === 0 && <T c="muted" center>{none}</T>}
      {make && !loading && typed.length > 1 && !shown.some((t) => t.name.toLowerCase() === typed.toLowerCase()) && (
        <List><Row testID="make-team" icon={Plus} title={`Make a new team "${typed}"`} note="Add its players while you score" disabled={making} end={making ? <ActivityIndicator color={colors.brand} /> : <View />} onPress={() => void makeIt()} /></List>
      )}
      {shown.length > 0 && (
        <List>
          {shown.map((t) => (
            <Row key={t.id} testID={`team-${t.name}`} title={t.name} note={t.id === taken ? "Already the other team" : t.player_count ? `${t.player_count} players` : null} disabled={t.id === taken} chosen={t.id === chosen} lead={<Crest name={t.name} short={t.short_name} size={36} />} end={t.id === chosen ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => pick(t.id)} />
          ))}
        </List>
      )}
    </Sheet>
  );
}
