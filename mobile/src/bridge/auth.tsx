/**
 * `~/lib/auth` for the app: who is signed in. Google's own sign-in sheet
 * instead of a page, and no session cookie: Firebase keeps the person signed
 * in on the phone, and each request carries their token (`./globals`).
 */

import { GoogleSignin, isErrorWithCode, statusCodes } from "@react-native-google-signin/google-signin";
import {
  GoogleAuthProvider,
  onIdTokenChanged,
  signInWithCredential,
  signOut as firebaseSignOut,
  type AuthCredential,
} from "firebase/auth";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { signOutEverywhere } from "@/data/account";
import { getFirebaseAuth, toAppUser } from "~/lib/firebase/client";
import { toAuthError, type AppUser, type AuthError } from "~/lib/firebase/auth-types";
import { clearScorerData } from "~/lib/offline-match-cache";
import { clearMyPlayers } from "~/lib/my-players";
import { matchesWithPendingActions } from "~/lib/offline-queue";
import { clearRecentPlayers } from "~/lib/recent-players";
import { GOOGLE } from "./env";

type Result = Promise<{ error: AuthError | null }>;

interface AuthContextType {
  user: AppUser | null;
  loading: boolean;
  signInWithGoogle: () => Result;
  /** Sample data only: signs in as somebody made up. */
  signInAsSample: (email: string, name: string) => Result;
  signOut: (options?: { everywhere?: boolean }) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** The server's reasons to refuse an account, as Firebase names them. */
const REFUSALS: Record<string, string> = {
  account_blocked: "auth/user-disabled",
  signed_out_everywhere: "app/signed-out-everywhere",
  email_not_verified: "app/email-not-verified",
};

class Refused extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** The server lets the account in and makes its profile (or refuses it). */
async function admit(): Promise<void> {
  const res = await fetch("/api/app/session", { method: "POST" });
  if (res.ok) return;
  const { error } = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Refused(REFUSALS[error ?? ""] ?? "app/try-again");
}

async function signInWith(credential: AuthCredential): Result {
  const auth = getFirebaseAuth();
  try {
    await signInWithCredential(auth, credential);
    await admit();
    return { error: null };
  } catch (err) {
    // Half signed in would look signed in and be refused at every tap.
    await firebaseSignOut(auth).catch(() => undefined);
    return { error: toAuthError(err) };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (GOOGLE.webClientId) GoogleSignin.configure(GOOGLE);
    return onIdTokenChanged(getFirebaseAuth(), (current) => {
      const next = current ? toAppUser(current) : null;
      // A renewed token is the same person: nothing on screen changes.
      setUser((shown) => (JSON.stringify(shown) === JSON.stringify(next) ? shown : next));
      setLoading(false);
    });
  }, []);

  const signInWithGoogle = useCallback(async (): Result => {
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const answer = await GoogleSignin.signIn();
      if (answer.type === "cancelled") return { error: null };
      return signInWith(GoogleAuthProvider.credential(answer.data.idToken));
    } catch (err) {
      if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) {
        return { error: null };
      }
      return { error: toAuthError(err) };
    }
  }, []);

  const signInAsSample = useCallback((email: string, name: string): Result => {
    const claims = { sub: email, email, email_verified: true, name };
    return signInWith(GoogleAuthProvider.credential(JSON.stringify(claims)));
  }, []);

  const signOut = useCallback(async ({ everywhere = false } = {}) => {
    if (everywhere) await signOutEverywhere();
    // Balls not sent yet stay for this person's next sign-in.
    await clearScorerData(matchesWithPendingActions());
    clearMyPlayers();
    clearRecentPlayers();
    if (GOOGLE.webClientId) await GoogleSignin.signOut().catch(() => undefined);
    await firebaseSignOut(getFirebaseAuth());
  }, []);

  const refreshUser = useCallback(async () => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    await current.reload();
    setUser(toAppUser(current));
  }, []);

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
