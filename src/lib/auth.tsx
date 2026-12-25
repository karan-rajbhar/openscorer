"use client";

import {
  getRedirectResult,
  GoogleAuthProvider,
  onIdTokenChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { getFirebaseAuth, toAppUser } from "~/lib/firebase/client";
import { clearAppCaches } from "~/lib/pwa/service-worker";
import { clearScorerData } from "~/lib/offline-match-cache";
import { clearMyPlayers } from "~/lib/my-players";
import { clearRecentPlayers } from "~/lib/recent-players";
import { clearPastedText } from "~/lib/auction/pasted-text";
import { clearShortlists } from "~/lib/auction/shortlist";
import { forgetBlocks } from "~/lib/blocks/on-device";
import { forgetWaiting } from "~/lib/reports/on-device";
import { noteNewAccount } from "~/lib/claims/on-device";
import { accept } from "~/lib/legal/accepted";
import { matchesWithPendingActions } from "~/lib/offline-queue";
import { removeDevicePush } from "~/lib/push/client";
import {
  toAuthError,
  type AppUser,
  type AppUserMetadata,
  type AuthError,
} from "~/lib/firebase/auth-types";

type Result = Promise<{ error: AuthError | null }>;

interface AuthContextType {
  user: AppUser | null;
  loading: boolean;
  /** `loginHint` makes Google suggest that account first. */
  signInWithGoogle: (loginHint?: string) => Result;
  /** Why a redirect sign-in failed after returning to the app, if it did. */
  redirectError: AuthError | null;
  /**
   * Back from Google's page and still making the session (redirect sign-in,
   * phones): the sign-in screen says so instead of looking untouched (N3).
   */
  signingIn: boolean;
  /**
   * `everywhere`: on all the account's devices. Throws, still signed in,
   * when the server could not do that.
   */
  signOut: (options?: { everywhere?: boolean }) => Promise<void>;
  /**
   * The account's name or photo changed on the server: show it here too.
   * `saved`, what it is now, shows at once, whether or not the server can be
   * asked for the rest.
   */
  refreshUser: (saved?: AppUserMetadata) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Readable twin of the HTTP-only session cookie, set by the session route,
 * so the browser can tell whether the server still believes it is signed in.
 */
const SESSION_HINT_COOKIE = "cric_session_hint";

function hasServerSessionHint(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split("; ")
    .some((c) => c.startsWith(`${SESSION_HINT_COOKIE}=`));
}

const NOT_VERIFIED = "app/email-not-verified";
const BLOCKED = "auth/user-disabled";
const ENDED = "app/signed-out-everywhere";

/** The session route's refusals. */
const REFUSALS: Record<string, string> = {
  account_blocked: BLOCKED,
  signed_out_everywhere: ENDED,
};

/** The server will not have this account: it is signed out here too. */
function isRefused(err: unknown): boolean {
  const { code } = toAuthError(err);
  return code === NOT_VERIFIED || code === BLOCKED || code === ENDED;
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/**
 * How long app start waits for the session sync when the server already
 * holds a session (hint cookie) before rendering anyway; on a weak signal
 * the scoring screen must not sit behind a spinner. The sync still finishes
 * in the background.
 */
export const SESSION_SYNC_GRACE_MS = 4000;

/**
 * Popup failures where a full-page redirect still works (popup blockers,
 * in-app browsers and other environments without popups). A user closing
 * the popup is a cancel, not one of these.
 */
const REDIRECT_FALLBACK_CODES = new Set([
  "auth/popup-blocked",
  "auth/operation-not-supported-in-this-environment",
]);

export function shouldFallbackToRedirect(err: unknown): boolean {
  const code = toAuthError(err).code;
  return code !== undefined && REDIRECT_FALLBACK_CODES.has(code);
}

/**
 * Whether Google sign-in stays in this tab. On a touch-first device a popup
 * is a second tab, and its result has to get back to a page the browser has
 * put in the background; when it does not, Firebase reports the window as
 * closed even though the sign-in worked at Google. A redirect has no such
 * hand-off, and `/__/auth` is on our own domain, so it stays first-party. By
 * pointer, not user agent: Android tablets send no "Mobile".
 */
function signsInThisTab(): boolean {
  return window.matchMedia?.("(pointer: coarse)").matches ?? false;
}

/** Marks a pending redirect sign-in so only the return trip asks for it. */
const REDIRECT_PENDING_KEY = "cric_google_redirect";

function markRedirectPending(): void {
  try {
    sessionStorage.setItem(REDIRECT_PENDING_KEY, "1");
  } catch {
    // Storage blocked: the redirect result is then picked up by onIdTokenChanged.
  }
}

function takeRedirectPending(): boolean {
  try {
    const pending = sessionStorage.getItem(REDIRECT_PENDING_KEY) !== null;
    sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    return pending;
  } catch {
    return false;
  }
}

export function createGoogleProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: "select_account",
    ...(loginHint ? { login_hint: loginHint } : {}),
  });
  return provider;
}

/**
 * Sends the ID token to the server so it can issue the session cookie, and
 * answers with who that is by their profile. The server refuses accounts
 * whose email is not verified and blocked ones; those are signed out here too.
 */
async function syncServerSession(
  user: FirebaseUser | null,
): Promise<AppUser | null> {
  if (!user) {
    await fetch("/api/auth/session", { method: "DELETE" }).catch(
      () => undefined,
    );
    return null;
  }
  const idToken = await user.getIdToken();
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (res.status === 403) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    await firebaseSignOut(getFirebaseAuth()).catch(() => undefined);
    // The server forgot this device too; the browser would still say On.
    if (body?.error === "signed_out_everywhere") void removeDevicePush();
    throw Object.assign(new Error("Sign-in refused"), {
      code: REFUSALS[body?.error ?? ""] ?? NOT_VERIFIED,
    });
  }
  if (!res.ok) {
    throw new Error("Could not sign you in. Check your connection and try again.");
  }
  // Their first time here: "Is one of these you?".
  const body = (await res.json().catch(() => null)) as {
    fresh?: boolean;
    user?: AppUser;
  } | null;
  if (body?.fresh === true) noteNewAccount(user.uid);
  return body?.user ?? null;
}

export function AuthProvider({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  /**
   * The user the server resolved from the session cookie (root layout). With
   * one, the first render is already signed in; Firebase Auth then confirms
   * it in the browser, or signs the user out if it disagrees.
   */
  initialUser?: AppUser | null;
}) {
  const isOverlay =
    typeof window !== "undefined" &&
    window.location.pathname.startsWith("/overlay");
  const [user, setUser] = useState<AppUser | null>(initialUser);
  // The OBS overlay runs unauthenticated; skip auth bootstrapping there.
  // Nothing is pending when the server already named the user.
  const [loading, setLoading] = useState(!isOverlay && !initialUser);
  const [redirectError, setRedirectError] = useState<AuthError | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const router = useRouter();
  const syncedUidRef = useRef<string | null>(null);
  /** Signed in locally but the server session still needs syncing. */
  const resyncUidRef = useRef<string | null>(null);
  const popupFailedRef = useRef(false);
  /** The session request in flight, shared by the token listener and the
   * sign-in that set it off, so one sign-in sends one request. */
  const inflightRef = useRef<{ uid: string; done: Promise<void> } | null>(
    null,
  );
  /** Their name and photo as everybody else sees them: this browser's own
   * copy of the account has Google's, or older ones. */
  const profileRef = useRef({ user: initialUser, turn: 0 });
  const turnRef = useRef(0);
  const asSeen = useCallback((firebaseUser: FirebaseUser): AppUser => {
    const user = toAppUser(firebaseUser);
    const profile = profileRef.current.user;
    return profile?.id === user.id
      ? { ...user, user_metadata: profile.user_metadata }
      : user;
  }, []);
  const askWhoTheyAre = useCallback(
    async (firebaseUser: FirebaseUser): Promise<void> => {
      const turn = ++turnRef.current;
      const user = await syncServerSession(firebaseUser);
      // Asked before a change and answered after it, it would undo it here.
      if (user && turn > profileRef.current.turn) {
        profileRef.current = { user, turn };
      }
      // Shown already while the answer was on its way, unless they left.
      setUser((shown) =>
        shown?.id === firebaseUser.uid ? asSeen(firebaseUser) : shown,
      );
    },
    [asSeen],
  );

  const syncSession = useCallback(
    (firebaseUser: FirebaseUser): Promise<void> => {
      const current = inflightRef.current;
      if (current?.uid === firebaseUser.uid) return current.done;
      const done = askWhoTheyAre(firebaseUser)
        .then(() => {
          syncedUidRef.current = firebaseUser.uid;
        })
        .finally(() => {
          if (inflightRef.current?.done === done) inflightRef.current = null;
        });
      inflightRef.current = { uid: firebaseUser.uid, done };
      return done;
    },
    [askWhoTheyAre],
  );

  useEffect(() => {
    if (isOverlay) return;

    const auth = getFirebaseAuth();

    // Offline (or the sync failed on the network): Firebase still has the
    // user from IndexedDB, so keep them signed in and sync once back online.
    const syncLater = (firebaseUser: FirebaseUser) => {
      resyncUidRef.current = firebaseUser.uid;
      setUser(asSeen(firebaseUser));
    };

    const syncNow = async (firebaseUser: FirebaseUser) => {
      await syncSession(firebaseUser);
      resyncUidRef.current = null;
    };

    const unsubscribe = onIdTokenChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          if (syncedUidRef.current !== firebaseUser.uid) {
            if (isOffline()) {
              syncLater(firebaseUser);
              return;
            }
            const sync = syncNow(firebaseUser);
            if (hasServerSessionHint()) {
              // Already signed in on the server: render after a short grace
              // period even if the network is slow; the sync carries on.
              const settled = await Promise.race([
                sync.then(() => true),
                new Promise<false>((resolve) =>
                  setTimeout(() => resolve(false), SESSION_SYNC_GRACE_MS),
                ),
              ]);
              if (!settled) {
                syncLater(firebaseUser);
                sync.catch((err: unknown) => {
                  if (isRefused(err)) setUser(null);
                });
                return;
              }
            } else {
              await sync;
            }
          }
          setUser(asSeen(firebaseUser));
        } else {
          // Never clear the server session from an offline device.
          if (isOffline()) {
            setUser(null);
            return;
          }
          // The browser is signed out but the server may still hold a session
          // cookie (expired token, account recreated, emulator restart).
          // Clear it so server-rendered pages and the route guard agree.
          if (syncedUidRef.current || hasServerSessionHint()) {
            void removeDevicePush();
            await syncServerSession(null);
            syncedUidRef.current = null;
            router.refresh();
          }
          setUser(null);
        }
      } catch (err) {
        console.error("Auth session sync failed:", err);
        const refused = isRefused(err);
        if (firebaseUser && !refused) {
          syncLater(firebaseUser);
        } else {
          setUser(null);
        }
      } finally {
        setLoading(false);
      }
    });

    const onOnline = () => {
      const current = auth.currentUser;
      if (!current || resyncUidRef.current !== current.uid) return;
      syncNow(current).catch((err: unknown) => {
        console.error("Auth session resync failed:", err);
        if (isRefused(err)) setUser(null);
      });
    };
    window.addEventListener("online", onOnline);

    return () => {
      unsubscribe();
      window.removeEventListener("online", onOnline);
    };
  }, [isOverlay, router, syncSession, asSeen]);

  const finishSignIn = useCallback(
    async (firebaseUser: FirebaseUser) => {
      // "By continuing you accept the Terms": before any page knows them.
      accept(firebaseUser.uid);
      // The token listener may have synced this sign-in already.
      if (syncedUidRef.current !== firebaseUser.uid) {
        await syncSession(firebaseUser);
      }
      setUser(asSeen(firebaseUser));
    },
    [syncSession, asSeen],
  );

  // Back from a redirect sign-in: create the session cookie the same way the
  // popup path does, and keep the error for the login page.
  useEffect(() => {
    if (isOverlay || !takeRedirectPending()) return;
    void Promise.resolve()
      .then(() => setSigningIn(true))
      .then(() => getRedirectResult(getFirebaseAuth()))
      .then(async (result) => {
        if (result) await finishSignIn(result.user);
      })
      .catch((err: unknown) => {
        console.error("Google redirect sign-in failed:", err);
        setRedirectError(toAuthError(err));
      })
      .finally(() => setSigningIn(false));
  }, [isOverlay, finishSignIn]);

  const signInWithGoogle = useCallback(
    async (loginHint?: string): Result => {
      setRedirectError(null);
      const auth = getFirebaseAuth();
      const provider = createGoogleProvider(loginHint);
      if (!signsInThisTab() && !popupFailedRef.current) {
        try {
          const cred = await signInWithPopup(auth, provider);
          await finishSignIn(cred.user);
          return { error: null };
        } catch (err) {
          const error = toAuthError(err);
          // Closed, or lost on its way back: the next try stays in this tab.
          popupFailedRef.current = error.code === "auth/popup-closed-by-user";
          if (!shouldFallbackToRedirect(err)) return { error };
        }
      }
      // No popup here, or the browser refused it. The page navigates away;
      // the result is handled when the app loads again.
      try {
        markRedirectPending();
        await signInWithRedirect(auth, provider);
        return { error: null };
      } catch (err) {
        takeRedirectPending();
        return { error: toAuthError(err) };
      }
    },
    [finishSignIn],
  );

  const signOut = useCallback(async ({ everywhere = false } = {}) => {
    // First, while this session can still ask for it.
    if (everywhere) {
      const res = await fetch("/api/auth/session?everywhere=1", {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not sign out the other devices");
    }
    // While the session still exists: this device stops getting this
    // user's notifications.
    await removeDevicePush();
    try {
      await firebaseSignOut(getFirebaseAuth());
    } catch (err) {
      console.error("Sign out error:", err);
    }
    await syncServerSession(null);
    syncedUidRef.current = null;
    resyncUidRef.current = null;
    setUser(null);
    // Cached scoring pages and per-match data hold this user's view; don't
    // leave them behind (except what queued actions still need to be sent).
    await clearAppCaches(true);
    await clearScorerData(matchesWithPendingActions());
    clearRecentPlayers();
    clearShortlists();
    clearPastedText();
    clearMyPlayers();
    forgetBlocks();
    forgetWaiting();
    router.push("/");
    router.refresh();
  }, [router]);

  const refreshUser = useCallback(async (saved?: AppUserMetadata) => {
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    if (saved) {
      const before = asSeen(current);
      const user_metadata = { ...before.user_metadata, ...saved };
      profileRef.current = {
        user: { ...before, user_metadata },
        turn: ++turnRef.current,
      };
      setUser((shown) =>
        shown?.id === current.uid ? asSeen(current) : shown,
      );
    }
    try {
      await current.reload();
      await askWhoTheyAre(current);
    } catch (err) {
      // Saved already; the next page load picks up the rest.
      console.error("Refreshing the signed-in user failed:", err);
    }
  }, [askWhoTheyAre, asSeen]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signInWithGoogle,
        redirectError,
        signingIn,
        signOut,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
