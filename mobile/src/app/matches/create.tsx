import { Redirect, useLocalSearchParams } from "expo-router";
import { SlidersHorizontal, Timer } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DetailsSheet } from "@/new-match/details-sheet";
import { OversSheet } from "@/new-match/overs-sheet";
import { PlayersSheet } from "@/new-match/players-sheet";
import { detailWords, inningsOf, lengthOfTournament, lengthWords, startsAt, withLength, type Side } from "@/new-match/setup";
import { Sides } from "@/new-match/sides";
import { TeamSheet } from "@/new-match/team-sheet";
import { useNewMatch, type NewMatch as Match } from "@/new-match/use-new-match";
import { Tiles } from "@/scoring/ball-sheets";
import { Button } from "@/ui/button";
import { List, Row, SectionTitle } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useAuth } from "~/lib/auth";

/**
 * Two teams and the overs: that is a match. It begins as the last one was, so
 * the same two teams again are two taps. The rest is in one quiet row. Opened
 * from a tournament or a club (`?tournamentId=`, `?clubId=`), it is for that.
 */
export default function NewMatch() {
  const { user, loading } = useAuth();
  const asked = useLocalSearchParams<{ tournamentId?: string; clubId?: string }>();
  if (!loading && !user) return <Redirect href="/sign-in" />;
  if (!user) return <Screen><Bone height={160} round={radius.lg} /><Bone height={200} round={radius.lg} /></Screen>;
  return <Form key={`${asked.tournamentId} ${asked.clubId}`} uid={user.id} asked={asked} />;
}

function Form({ uid, asked }: { uid: string; asked: { tournamentId?: string; clubId?: string } }) {
  const m = useNewMatch(uid, asked);
  const [sheet, setSheet] = useState<null | "team" | "players" | "overs" | "details">(null);
  const [side, setSide] = useState<Side>(1);
  const { 1: team1, 2: team2 } = m.sides;
  const close = () => setSheet(null);
  const show = (what: "team" | "players" | "overs" | "details", n = side) => {
    m.forget();
    setSide(n);
    setSheet(what);
  };
  // The button is the next thing to do, whatever that is: the thumb stays where it is.
  const next = () => {
    if (!m.missing) return void m.create();
    if (!team1 || !team2) return show("team", team1 ? 2 : 1);
    show(startsAt(m.details) ? "overs" : "details");
  };
  const stopped = !m.online && (m.trouble || !m.missing) ? "No internet: a match needs it to be made" : m.trouble ? "Your teams did not load" : !m.ready ? "Loading your teams" : null;
  const only = team1 && team2 && m.clubSide !== "both" ? (m.clubSide === "team1" ? team1 : team2).name : null;
  return (
    <>
      <Screen contentContainerStyle={{ paddingBottom: 16 }}>
        {m.tournament || m.club ? <T v="small" c="muted">{`For ${(m.tournament ?? m.club)?.name}${m.club && only ? `. Only the stats of ${only} count for it.` : ""}`}</T> : null}
        {m.trouble ? <CouldNotLoad what="your teams" error={m.trouble} onRetry={m.retry} /> : <Sides m={m} onTeam={(n) => show("team", n)} onPlayers={(n) => show("players", n)} />}
        <Overs m={m} onOther={() => show("overs")} />
        <List><Row testID="details" icon={SlidersHorizontal} {...detailWords(m.rules, m.details)} onPress={() => show("details")} /></List>
      </Screen>
      <Foot problem={m.problem}>
        <Button testID="create-match" wide label={stopped ?? m.missing ?? (m.details.later ? "Put it in the fixtures" : "Start the match")} disabled={Boolean(stopped)} busy={m.busy} onPress={next} />
      </Foot>
      {/* The other side is what comes next. */}
      <TeamSheet m={m} open={sheet === "team"} side={side} onClose={close} onPicked={() => (side === 1 && !team2 ? setSide(2) : close())} />
      <PlayersSheet m={m} open={sheet === "players"} side={side} onClose={close} />
      <OversSheet m={m} open={sheet === "overs"} onClose={close} />
      <DetailsSheet m={m} open={sheet === "details"} onClose={close} />
    </>
  );
}

const OVERS = [5, 6, 8, 10, 12, 15, 20, 50].map((value) => ({ value, label: String(value) }));

/** One tap for the usual ones. A Test, two innings each and a tournament's own are said, and changed on purpose. */
function Overs({ m: { rules, setRules, tournament }, onOther }: { m: Match; onOther: () => void }) {
  const whose = tournament ? lengthOfTournament(rules, tournament) : null;
  if (whose || inningsOf(rules) !== "one") {
    const what = rules.matchFormat === "Test" ? "Two innings each, no limit of overs" : null;
    return <List><Row testID="overs" icon={Timer} title={lengthWords(rules)} note={whose ?? what} end={<T v="label" c="onSoft">Change</T>} onPress={onOther} /></List>;
  }
  const overs = rules.oversPerInnings;
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title={OVERS.some((o) => o.value === overs) ? "Overs a side" : lengthWords(rules)} action="Other length" onAction={onOther} />
      <Tiles across={4} items={OVERS} value={overs} onChange={(n) => setRules(withLength(rules, "one", n, rules.days))} />
    </View>
  );
}

/** Stays in reach of the thumb, with why it did not work the last time. */
function Foot({ problem, children }: { problem: string | null; children: ReactNode }) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(inset.bottom, 10) }}>
      <View style={{ width: "100%", maxWidth: 688, alignSelf: "center", gap: 8 }}>
        {problem ? <T v="small" c="danger" center accessibilityLiveRegion="polite">{problem}</T> : null}
        {children}
      </View>
    </View>
  );
}
