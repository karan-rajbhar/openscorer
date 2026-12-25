import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import Svg, { G, Path, Rect } from "react-native-svg";
import { GOOGLE, SAMPLE_DATA } from "@/bridge/env";
import { inTime } from "@/claims/claims";
import { FirstTime } from "@/claims/first-time";
import { calledLikeMe } from "@/data/claims";
import { readListsAgain } from "@/data/list-query";
import { WithLinks } from "@/legal/with-links";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Screen } from "@/ui/screen";
import { T } from "@/ui/text";
import { Press } from "@/ui/press";
import { radius, TOUCH, useColors } from "@/ui/theme";
import { useAuth } from "@/bridge/auth";
import type { AuthError } from "~/lib/firebase/auth-types";
import { invitedEmail } from "~/lib/invited";
import { BY_CONTINUING } from "~/lib/legal/text";

/** Made-up people of the sample data (`firebase/seed/data.json`). */
const SAMPLES = [
  { email: "scorer@example.com", name: "Sample Scorer" },
  { email: "viewer@example.com", name: "Sample Viewer" },
  // Not in it: the first time it is a new account. Asked "Have you played before?" once a team has a "nils".
  { email: "nils@example.com", name: "Nils Holm" },
];

/** A slow line holds nobody up: what is there later is asked on Home. */
const WAIT_MS = 2_000;

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

export function Mark({ size = 72 }: { size?: number }) {
  const colors = useColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessibilityLabel="OpenScorer">
      <Rect width={32} height={32} rx={9} fill={colors.brand} />
      <G fill={colors.card}>
        <Rect x={8} y={10.5} width={4} height={15.5} rx={2} />
        <Rect x={14} y={10.5} width={4} height={15.5} rx={2} />
        <Rect x={20} y={10.5} width={4} height={15.5} rx={2} />
        <Rect x={8} y={6.5} width={7} height={2} rx={1} />
        <Rect x={17} y={6.5} width={7} height={2} rx={1} />
      </G>
    </Svg>
  );
}

/** Google's own mark, in its own colours, as its rules ask. */
const GoogleMark = () => (
  <Svg width={20} height={20} viewBox="0 0 48 48">
    <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </Svg>
);

export default function SignIn() {
  const colors = useColors();
  const queries = useQueryClient();
  /** `known`: on the way back to a player they said to be, or to who waits for their yes. `invite`: to what they are invited to, by this email. */
  const { known, invite } = useLocalSearchParams<{ known?: string; invite?: string }>();
  const email = invitedEmail(invite);
  const { user, signInWithGoogle, signInAsSample } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asks, setAsks] = useState(false);

  const run = async (who: string, work: () => Promise<{ error: AuthError | null; fresh?: string }>) => {
    setBusy(who);
    setError(null);
    const res = await work();
    if (!res.error) {
      // The pages behind asked as soon as there was a user. By now the server has let them in, and made them what they were invited to be.
      void queries.resetQueries({ queryKey: ["isMatchAdmin"] });
      void queries.resetQueries({ queryKey: ["canProduceOverlay"] });
      void readListsAgain(queries, "matchDetail");
    }
    const found = res.fresh && !known && !email ? await inTime(queries.fetchQuery(calledLikeMe(res.fresh)), WAIT_MS) : null;
    setBusy(null);
    if (res.error) setError(res.error.message);
    else if (found?.length) setAsks(true);
    else leave();
  };

  if (asks && user) return <FirstTime uid={user.id} onLeave={leave} />;
  return (
    <Screen contentContainerStyle={{ paddingTop: 40, gap: 22 }}>
      <View style={{ alignItems: "center", gap: 14 }}>
        <Mark />
        <T v="title" center>Score every ball</T>
        {email ? (
          <View style={{ gap: 4 }}>
            <T c="muted" center>Your invitation is for this account. Choose it when Google asks:</T>
            <T v="strong" center>{email}</T>
          </View>
        ) : <T c="muted" center>Sign in to score matches, make teams and keep your own figures. Following a match needs no account.</T>}
      </View>
      {GOOGLE.webClientId ? (
        <Press
          once
          onPress={() => void run("google", () => signInWithGoogle(email ?? undefined))}
          disabled={busy !== null}
          accessibilityLabel="Continue with Google"
          style={{ minHeight: TOUCH + 4, borderRadius: radius.full, borderWidth: 1, borderColor: colors.input, backgroundColor: colors.card, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 }}
        >
          <GoogleMark />
          <T v="strong">{busy === "google" ? "Signing in…" : "Continue with Google"}</T>
        </Press>
      ) : null}
      {error ? <T c="danger" center accessibilityLiveRegion="polite">{error}</T> : null}
      <WithLinks v="small" c="muted" center text={BY_CONTINUING} />
      {SAMPLE_DATA ? (
        <Card style={{ padding: 16, gap: 10 }}>
          <T v="label">Sample data</T>
          <T v="small" c="muted">This build uses made-up matches on the computer it was built on. Choose who to be:</T>
          {SAMPLES.map((s) => (
            <Button key={s.email} wide look="soft" label={s.name} busy={busy === s.email} disabled={busy !== null} testID={`as-${s.email}`} onPress={() => void run(s.email, () => signInAsSample(s.email, s.name))} />
          ))}
        </Card>
      ) : null}
      {!GOOGLE.webClientId && !SAMPLE_DATA ? <T c="muted" center>Signing in is not set up in this build.</T> : null}
    </Screen>
  );
}
