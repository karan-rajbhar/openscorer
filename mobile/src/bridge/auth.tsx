/**
 * `~/lib/auth` for the app: who is signed in. Google's own sign-in sheet
 * instead of a page, and no session cookie: Firebase keeps the person signed
 * in on the phone, and each request carries their token (`./globals`).
 */

import { GoogleSignin, isErrorWithCode, statusCodes } from "@react-native-google-signin/google-signin";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GoogleAuthProvider,
  onIdTokenChanged,
  signInWithCredential,
  signOut as firebaseSignOut,
  type AuthCredential,
} from "firebase/auth";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { signOutEverywhere } from "@/data/account";
import { clearFiles } from "@/files/send-file";
import { getFirebaseAuth, toAppUser } from "~/lib/firebase/client";
import { clearPastedText } from "~/lib/auction/pasted-text";
import { clearShortlists } from "~/lib/auction/shortlist";
import { forgetBlocks } from "~/lib/blocks/on-device";
import { forgetWaiting } from "~/lib/reports/on-device";
import { toAuthError, type AppUser, type AuthError } from "~/lib/firebase/auth-types";
import { clearScorerData } from "~/lib/offline-match-cache";
import { clearMyPlayers } from "~/lib/my-players";
import { matchesWithPendingActions } from "~/lib/offline-queue";
import { clearRecentPlayers } from "~/lib/recent-players";
import { accept } from "~/lib/legal/accepted";
import { admit, Refused } from "./admit";
import { GOOGLE } from "./env";
import { describeError, reportClientError } from "./report-error";

/** `fresh`: their id, when the account is new. */
type Result = Promise<{ error: AuthError | null; fresh?: string }>;

interface AuthContextType {
  user: AppUser | null;
  loading: boolean;
  /** `loginHint`: the account to begin with. Only an iPhone is told; Android asks which one. */
  signInWithGoogle: (loginHint?: string) => Result;
  /** Sample data only: signs in as somebody made up. */
  signInAsSample: (email: string, name: string) => Result;
  signOut: (options?: { everywhere?: boolean }) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Who somebody is by their profile, which is what everybody else sees. The
 * account on the phone only has Google's name and photo, or older ones of
 * theirs. Asked by the sign-in, as the app starts, and when it comes back.
 */
const meOf = (uid: string) => ({
  queryKey: ["me", uid], queryFn: admit, staleTime: 10 * 60_000, retry: false, refetchInterval: false as const,
  // Without a signal a sign-in says so instead of waiting for one.
  networkMode: "always" as const, refetchOnReconnect: true,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const queries = useQueryClient();
  const [account, setAccount] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const { data: me, refetch } = useQuery({ ...meOf(account?.id ?? ""), enabled: account !== null });
  const user = useMemo(() => (account && me?.user?.id === account.id ? { ...account, user_metadata: me.user.user_metadata } : account), [account, me]);

  // With the account too: the next start has them before anybody answers, and without a signal.
  useEffect(() => {
    const current = getFirebaseAuth().currentUser;
    if (!me?.user || me.user.id !== current?.uid) return;
    const { full_name, avatar_url } = me.user.user_metadata;
    if (current.displayName !== full_name || (current.photoURL ?? undefined) !== avatar_url) current.reload().catch(() => undefined);
  }, [me]);

  useEffect(() => {
    if (GOOGLE.webClientId) GoogleSignin.configure(GOOGLE);
    return onIdTokenChanged(getFirebaseAuth(), (current) => {
      const next = current ? toAppUser(current) : null;
      // However it came to that: a private club's figures are not for the next person.
      if (!next) clearFiles();
      // A renewed token is the same person: nothing on screen changes.
      setAccount((shown) => (JSON.stringify(shown) === JSON.stringify(next) ? shown : next));
      setLoading(false);
    });
  }, []);

  const signInWith = useCallback(async (credential: AuthCredential): Result => {
    const auth = getFirebaseAuth();
    // Not an answer from before: they may have been invited since, or blocked.
    queries.removeQueries({ queryKey: ["me"] });
    try {
      const { user: signedIn } = await signInWithCredential(auth, credential);
      const { fresh } = await queries.fetchQuery(meOf(signedIn.uid));
      // "By continuing you accept the Terms", says the page.
      accept(signedIn.uid);
      return { error: null, fresh: fresh ? signedIn.uid : undefined };
    } catch (err) {
      // Half signed in would look signed in and be refused at every tap.
      await firebaseSignOut(auth).catch(() => undefined);
      return { error: toAuthError(err) };
    }
  }, [queries]);

  const signInWithGoogle = useCallback(async (loginHint?: string): Result => {
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const answer = await GoogleSignin.signIn({ loginHint });
      if (answer.type === "cancelled") return { error: null };
      return signInWith(GoogleAuthProvider.credential(answer.data.idToken));
    } catch (err) {
      if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) {
        return { error: null };
      }
      // Google's sheet words its errors for developers ("DEVELOPER_ERROR").
      const { message, stack } = describeError(err);
      const code = isErrorWithCode(err) ? ` (${err.code})` : "";
      reportClientError({ kind: "error", message: `Google sign-in: ${message}${code}`, stack });
      return { error: toAuthError(new Refused("app/try-again")) };
    }
  }, [signInWith]);

  const signInAsSample = useCallback((email: string, name: string): Result => {
    const claims = { sub: email, email, email_verified: true, name };
    return signInWith(GoogleAuthProvider.credential(JSON.stringify(claims)));
  }, [signInWith]);

  const signOut = useCallback(async ({ everywhere = false } = {}) => {
    if (everywhere) await signOutEverywhere();
    // Balls not sent yet stay for this person's next sign-in.
    await clearScorerData(matchesWithPendingActions());
    clearMyPlayers();
    clearRecentPlayers();
    clearShortlists();
    clearPastedText();
    forgetBlocks();
    forgetWaiting();
    if (GOOGLE.webClientId) await GoogleSignin.signOut().catch(() => undefined);
    await firebaseSignOut(getFirebaseAuth());
  }, []);

  const refreshUser = useCallback(async () => {
    // What the start asked may still be out: that answer is from before the change.
    await queries.cancelQueries({ queryKey: ["me"] });
    await refetch();
  }, [queries, refetch]);

  const value = useMemo(
    () => ({ user, loading, signInWithGoogle, signInAsSample, signOut, refreshUser }),
    [user, loading, signInWithGoogle, signInAsSample, signOut, refreshUser],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextType {
  const value = use(AuthContext);
  if (!value) throw new Error("useAuth needs an AuthProvider above it");
  return value;
}
