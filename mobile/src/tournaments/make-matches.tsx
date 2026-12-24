import { useQuery } from "@tanstack/react-query";
import { Check, Handshake } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { Tiles } from "@/scoring/ball-sheets";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { DateField, TimeField } from "@/ui/date-field";
import { Field } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { whyFailed } from "@/ui/load-state";
import { Bone } from "@/ui/states";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { rescheduleMatch } from "~/app/matches/reschedule";
import { generateTournamentFixtures } from "~/app/tournaments/actions";
import { createNextRound, previewNextRound, putThrough, type UndecidedMatch } from "~/app/tournaments/bracket-actions";
import { cardDate } from "~/lib/dates";
import { localDateTimeToIso, todayLocalDateInput, toLocalDateTimeInput } from "~/lib/local-datetime";
import { roundAt } from "~/lib/tournament-scheduler";
import type { CupMatch, TournamentPage } from "@/data/tournament";
import { teamsIn } from "./page";
import { firstDay, fixturesToMake, stillToMeet } from "./rounds";
import { useSend } from "./send";

const matchesOf = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;

interface When { day: string; time: string }

function WhenFields({ value, onChange, day = "First match" }: { value: When; onChange: (when: When) => void; day?: string }) {
  return (
    <>
      <DateField label={day} value={value.day} from={todayLocalDateInput()} onChange={(d) => onChange({ ...value, day: d })} />
      <TimeField label="Starts at" value={value.time} onChange={(time) => onChange({ ...value, time })} />
    </>
  );
}

/** A league's matches, all at once. */
export function FixturesView({ d, onClose }: { d: TournamentPage; onClose: () => void }) {
  const { busy, send } = useSend();
  const [when, setWhen] = useState(() => firstDay(d));
  const [every, setEvery] = useState<"day" | "week">("day");
  const teams = teamsIn(d.entries);
  const { matches: n, rounds } = fixturesToMake(teams.map((e) => e.team_id), d.matches);
  const left = stillToMeet(teams, d.matches);
  const at = localDateTimeToIso(when.day, when.time);
  const make = () => {
    if (at) void send("fixtures", () => generateTournamentFixtures(d.tournament.id, at, every), (_, there) => { toast.success(`${matchesOf(n)} made`); if (there) onClose(); });
  };
  if (!n) return <T c="muted">Every pair of teams has a match already. You can still add one with New match.</T>;
  return (
    <>
      <T>
        {left ?? `${matchesOf(n)}: every team against every other${d.tournament.tournament_format === "round_robin" ? ", once. Add the second meetings with New match" : ""}`}.
      </T>
      <WhenFields value={when} onChange={setWhen} />
      {rounds > 1 ? <Segmented label="A round" items={[{ value: "day", label: "A round a day" }, { value: "week", label: "A round a week" }]} value={every} onChange={setEvery} /> : null}
      {rounds > 1 && at ? <T v="small" c="muted">{rounds} rounds, the last on {cardDate(roundAt(at, rounds, every))}. Any match can be moved later.</T> : null}
      <Button testID="make-fixtures" wide label={`Make ${matchesOf(n)}`} busy={busy !== null} onPress={make} />
    </>
  );
}

const UP_TO = (n: number, from: number) => Array.from({ length: Math.max(0, n - from + 1) }, (_, i) => ({ value: from + i, label: String(from + i) }));

interface WhoGoesOnOf extends ReturnType<typeof useSend> {
  tournamentId: string;
  match: UndecidedMatch;
  onClose: () => void;
}

/** Who goes on from a match that nobody won. Answered it stays: until the next match is made it can be changed. */
function WhoGoesOn({ tournamentId, match: m, busy, send, onClose }: WhoGoesOnOf) {
  const colors = useColors();
  const side = (teamIds: string[], title: string, lead: ReactNode) => {
    const chosen = teamIds.join() === m.chosen.join();
    const what = `${m.id} ${teamIds.join()}`;
    return (
      <Row
        key={what} testID={`through-${title}`} title={title} titleLines={0} lead={lead} chosen={chosen} disabled={busy !== null}
        end={busy === what ? <ActivityIndicator color={colors.brand} /> : chosen ? <Check size={20} color={colors.onSoft} /> : null}
        onPress={() => { if (!chosen) void send(what, () => putThrough(tournamentId, m.id, teamIds)); }}
      />
    );
  };
  return (
    <>
      <View>
        <T v="small" c="muted">{m.label} · {m.ended}</T>
        <T v="strong" accessibilityRole="header">{m.final ? "Who gets the cup?" : "Who goes through?"}</T>
      </View>
      <List>
        {m.teams.map((t) => side([t.id], t.name, <Crest name={t.name} short={t.short_name} url={t.logo_url} size={36} />))}
        {m.final ? side(m.teams.map((t) => t.id), "They share it", <View style={{ width: 36, alignItems: "center" }}><Handshake size={22} color={colors.mutedText} /></View>) : null}
      </List>
      {m.chosen.length ? null : <Button wide look="ghost" label="Open the match" onPress={() => { onClose(); go(`/matches/${m.id}`); }} />}
    </>
  );
}

/** The groups, or a round of the knockout: seen before it is made. */
export function RoundView({ d, onClose }: { d: TournamentPage; onClose: () => void }) {
  const { id } = d.tournament;
  const { busy, send } = useSend();
  const [when, setWhen] = useState(() => firstDay(d));
  const [groupCount, setGroups] = useState(2);
  // Not chosen: the server plans with its own number, and says which.
  const [qualifiersPerGroup, setThrough] = useState<number>();
  const { data: answer, error, refetch, isFetching, isPaused } = useQuery({
    queryKey: ["app", "next-round", id, groupCount, qualifiersPerGroup],
    queryFn: () => previewNextRound(id, { groupCount, qualifiersPerGroup }),
    staleTime: 0,
    placeholderData: (before) => before,
  });
  // Also with an answer from before: a choice that was saved since has no tick in it, and another number of groups another round.
  if (error || isPaused || answer?.error) {
    return <><T c="muted">{answer?.error ?? whyFailed(error)}</T><Button wide look="outline" label="Try again" busy={isFetching} onPress={() => void refetch()} /></>;
  }
  const data = answer?.data;
  if (!data) return <><Bone height={56} /><Bone height={56} /><Bone height={56} /></>;
  // A server older than the app does not ask: then what it says stands.
  const asked = data.undecided ?? [];
  const through = qualifiersPerGroup ?? data.qualifiersPerGroup;
  const make = () => {
    const at = localDateTimeToIso(when.day, when.time);
    if (at) void send("round", () => createNextRound(id, { groupCount, qualifiersPerGroup: through }, at), (res, there) => { toast.success(`${res.data?.label ?? "Round"}: ${matchesOf(res.data?.count ?? 0)} made`); if (there) onClose(); });
  };
  return (
    <>
      {data.needsGroupCount ? <><T v="label">How many groups</T><Tiles across={4} items={UP_TO(Math.min(8, Math.floor(data.teamCount / 2)), 2)} value={groupCount} onChange={setGroups} /></> : null}
      {data.needsQualifiers ? <><T v="label">How many of each group go on</T><Tiles across={4} items={UP_TO(4, 1)} value={through} onChange={setThrough} /></> : null}
      {asked.map((m) => <WhoGoesOn key={m.id} tournamentId={id} match={m} busy={busy} send={send} onClose={onClose} />)}
      {data.message && !(asked.length > 0 && data.kind === "undecided") ? <T c="muted">{data.message}</T> : null}
      {data.matches.length > 0 ? (
        <>
          <T v="strong">{data.label}</T>
          <List>{data.matches.map((m, i) => <Row key={i} title={`${m.home} v ${m.away}`} titleLines={0} note={m.label === data.label ? null : m.label} />)}</List>
          {data.byes.length > 0 ? <T v="small" c="muted">Straight into the next round: {data.byes.join(", ")}</T> : null}
          <WhenFields value={when} onChange={setWhen} />
          <Button testID="make-round" wide label={`Make ${matchesOf(data.matches.length)}`} busy={busy === "round"} disabled={busy !== null || isFetching} onPress={make} />
        </>
      ) : null}
    </>
  );
}

/** Another day, time or ground for a match to come. */
export function MoveView({ match, onClose }: { match: CupMatch; onClose: () => void }) {
  const { busy, send } = useSend();
  const [when, setWhen] = useState<When>(() => {
    const [day = "", time = "10:00"] = toLocalDateTimeInput(match.scheduled_at).split("T");
    return { day, time };
  });
  const [venue, setVenue] = useState(match.venue ?? "");
  const at = localDateTimeToIso(when.day, when.time);
  // The umpires go along: what is not sent is taken off the match.
  const move = () => at && void send("move", () => rescheduleMatch(match.id, { scheduledAt: at, venue: venue.trim() || null, umpire1Name: match.umpire1_name ?? null, umpire2Name: match.umpire2_name ?? null }), (_, there) => { toast.success("The match is moved"); if (there) onClose(); });
  return (
    <>
      <WhenFields day="Day" value={when} onChange={setWhen} />
      <Field label="Ground" value={venue} onChangeText={setVenue} placeholder="Where they play" maxLength={120} autoCapitalize="words" returnKeyType="done" />
      <Button testID="move-match" wide label={at ? "Move the match" : "Choose a day"} disabled={!at} busy={busy !== null} onPress={move} />
    </>
  );
}
