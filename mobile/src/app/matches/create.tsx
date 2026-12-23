import { Redirect, router } from "expo-router";
import { Check, Plus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/bridge/toast";
import { Tiles } from "@/scoring/ball-sheets";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Field, SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { Press } from "@/ui/press";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { defaultTitle, formatForOvers, LIMITS, type SetupTeam } from "~/app/matches/create/match-setup";
import { createMatch } from "~/app/matches/mutations";
import { createTeamQuick } from "~/app/teams/actions";
import { useAuth } from "~/lib/auth";
import { useMatchWizardDataQuery } from "~/lib/hooks/useMatchQueries";
import { textHas } from "~/lib/utils";

const OVERS = [5, 6, 8, 10, 12, 15, 20, 50].map((value) => ({ value, label: String(value) }));

/** Two teams and the overs: that is a match. The rest can wait. */
export default function NewMatch() {
  const { user, loading } = useAuth();
  const queries = useQueryClient();
  const wizard = useMatchWizardDataQuery(user?.id);
  const [side, setSide] = useState<1 | 2 | null>(null);
  const [made, setMade] = useState<SetupTeam[]>([]);
  const [ids, setIds] = useState<{ 1: string | null; 2: string | null }>({ 1: null, 2: null });
  const [overs, setOvers] = useState<number | null>(null);
  const [other, setOther] = useState("");
  const [venue, setVenue] = useState("");
  const [wickets, setWickets] = useState("10");
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const teams = useMemo(() => [...made, ...((wizard.data?.teams ?? []) as SetupTeam[])], [made, wizard.data]);
  const team = (n: 1 | 2) => teams.find((t) => t.id === ids[n]);

  if (!loading && !user) return <Redirect href="/sign-in" />;
  const n = overs ?? Number(other);
  const missing = !ids[1] ? "Choose the first team"
    : !ids[2] ? "Choose the second team"
    : !(Number.isInteger(n) && n >= LIMITS.overs.min && n <= LIMITS.overs.max) ? "Choose the overs"
    : !(Number.isInteger(Number(wickets)) && Number(wickets) >= LIMITS.wickets.min && Number(wickets) <= LIMITS.wickets.max) ? "Wickets: 1 to 15"
    : null;
  const create = async () => {
    if (missing || !ids[1] || !ids[2]) return;
    setSaving(true);
    const res = await createMatch({
      title: defaultTitle(team(1), team(2)),
      matchFormat: formatForOvers(n),
      oversPerInnings: n,
      wicketsPerInnings: Number(wickets),
      team1Id: ids[1],
      team2Id: ids[2],
      venue: venue.trim() || undefined,
      scheduledAt: new Date().toISOString(),
    }).catch(() => ({ data: null, error: "The match was not made. Check your connection and try again." }));
    setSaving(false);
    const id = (res.data as { id?: string } | null)?.id;
    if (res.error || !id) {
      toast.error(res.error ?? "The match was not made. Try again.");
      return;
    }
    void queries.invalidateQueries({ queryKey: ["matches"] });
    router.replace(`/matches/${id}/score`);
  };
  return (
    <Screen>
      <T v="strong">Who is playing?</T>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Side n={1} team={team(1)} onPress={() => setSide(1)} />
        <Side n={2} team={team(2)} onPress={() => setSide(2)} />
      </View>
      <T v="strong">Overs a side</T>
      <Tiles across={4} items={OVERS} value={overs} onChange={(v) => { setOvers(v); setOther(""); }} />
      <Field label="Another number" value={other} onChangeText={(v) => { setOther(v.replace(/\D/g, "")); setOvers(null); }} keyboardType="number-pad" maxLength={2} placeholder="7" />
      {more ? (
        <>
          <Field label="Ground" value={venue} onChangeText={setVenue} placeholder="Where you play" maxLength={120} />
          <Field label="Wickets a side" value={wickets} onChangeText={(v) => setWickets(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={2} />
        </>
      ) : <Button look="ghost" label="Ground and wickets" onPress={() => setMore(true)} />}
      <Button testID="create-match" wide label={missing ?? "Start the match"} disabled={Boolean(missing)} busy={saving} onPress={() => void create()} />
      <TeamSheet
        open={side !== null}
        title={side === 2 ? "Second team" : "First team"}
        teams={teams}
        loading={wizard.isLoading}
        taken={side ? ids[side === 1 ? 2 : 1] : null}
        chosen={side ? ids[side] : null}
        onClose={() => setSide(null)}
        onMade={(t) => setMade((all) => [t, ...all])}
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

function TeamSheet({ open, title, teams, loading, taken, chosen, onClose, onPick, onMade }: {
  open: boolean; title: string; teams: SetupTeam[]; loading: boolean; taken: string | null; chosen: string | null; onClose: () => void; onPick: (id: string) => void; onMade: (t: SetupTeam) => void;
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
  const make = async () => {
    setMaking(true);
    const res = await createTeamQuick(typed).catch(() => ({ data: null, error: "The team was not made. Check your connection." }));
    setMaking(false);
    const team = res.data as SetupTeam | null;
    if (res.error || !team) {
      toast.error(res.error ?? "The team was not made.");
      return;
    }
    onMade(team);
    pick(team.id);
  };
  return (
    <Sheet open={open} tall onClose={onClose} title={title}>
      <SearchField value={query} onChange={setQuery} placeholder="Find a team, or type a new one" />
      {loading && <ActivityIndicator />}
      {!loading && !typed && teams.length === 0 && <T c="muted" center>You have no teams yet. Type a name above to make one.</T>}
      {typed.length > 1 && !shown.some((t) => t.name.toLowerCase() === typed.toLowerCase()) && (
        <List><Row testID="make-team" icon={Plus} title={`Make a new team "${typed}"`} note="Add its players while you score" disabled={making} end={making ? <ActivityIndicator /> : <View />} onPress={() => void make()} /></List>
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
