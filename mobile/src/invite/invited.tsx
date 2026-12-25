import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useEffect, useEffectEvent, useRef } from "react";
import { View } from "react-native";
import { useViewerQuery, type TournamentPage } from "@/data/tournament";
import { useOtherAccount } from "@/data/use-other-account";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { T } from "@/ui/text";
import { isTournamentOver } from "~/app/tournaments/rules";
import { useAuth } from "~/lib/auth";
import { useMatchAdminQuery } from "~/lib/hooks/useMatchQueries";
import { invitedEmail } from "~/lib/invited";
import type { Match } from "~/lib/match-types";
import { invitationSaid, type InvitedTo } from "./invitation";

interface InvitedProps {
  to: InvitedTo;
  /** Whoever looks has not got yet what the invitation gives. */
  needed: boolean;
  /** Once they are signed in and back on this page. */
  onIn?: () => void;
}

/** Above a page whose link was sent to somebody (`?invite=`), until that one is signed in. Only words: what they may do, the server says. */
export function Invited({ to, needed, onIn }: InvitedProps) {
  const email = invitedEmail(useLocalSearchParams<{ invite?: string }>().invite);
  const { user, loading } = useAuth();
  const inFront = useIsFocused();
  const signIn = `/sign-in?invite=${encodeURIComponent(email ?? "")}`;
  const { change, busy } = useOtherAccount(signIn);
  const isThem = email !== null && user?.email === email;
  const shown = email !== null && needed && !loading && !isThem;
  const asked = useRef(false);
  const goOn = useEffectEvent(() => onIn?.());
  // Not as soon as there is a user: the server lets them in while the sign-in page is still open.
  useEffect(() => {
    if (shown) asked.current = true;
    if (!isThem || !inFront || !asked.current) return;
    asked.current = false;
    goOn();
  }, [shown, isThem, inFront]);
  if (!shown) return null;
  const { title, note, action } = invitationSaid(to, email, user && (user.email ?? "somebody else"));
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <T v="strong">{title}</T>
        <T v="small" c="muted">{note}</T>
      </View>
      <Button testID="invited" wide look={user ? "outline" : "primary"} label={action} busy={busy} onPress={() => (user ? void change() : go(signIn))} />
    </Card>
  );
}

/** Scoring opens for scorers only and leads everybody else to the match: from here they get there once they are one. */
export function InvitedToScore({ match }: { match: Match }) {
  const { user } = useAuth();
  const { data: mayScore } = useMatchAdminQuery(match.id, user?.id);
  const over = match.status === "completed" || match.status === "abandoned";
  return <Invited to="match" needed={!over && (!user || mayScore === false)} onIn={() => router.replace(`/matches/${match.id}/score`)} />;
}

/** On the page of a tournament, for somebody who is to score all its matches: from here they go on to those. */
export function InvitedToScoreAll({ tournament: t, onIn }: { tournament: TournamentPage["tournament"]; onIn: () => void }) {
  const { user } = useAuth();
  const { data: viewer } = useViewerQuery(t.id);
  const scores = viewer?.organiser || Boolean(user && t.scorer_ids?.includes(user.id));
  return <Invited to="tournament" needed={(!user || viewer !== undefined) && !scores && !isTournamentOver(t.status)} onIn={onIn} />;
}
