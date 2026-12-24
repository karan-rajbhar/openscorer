"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useConfirm } from "~/components/ui/confirm-dialog";
import { useAuth } from "~/lib/auth";
import { getTotalPendingCount } from "~/lib/offline-queue";

/** The signed-in user's @username, once the server has said who they are. */
export function useUsername(): string | null {
  return useAuth().user?.user_metadata?.username ?? null;
}

/**
 * Sign out, after a warning when scoring actions have not reached the
 * server (they stay on the device). The warning is the app's own dialog
 * (N37): render `dialog` where the sign-out button is. On all devices: asked
 * first, as whoever scores on another one has to sign in again.
 */
export function useSignOut(): {
  signOut: () => Promise<void>;
  signOutEverywhere: () => Promise<void>;
  pending: boolean;
  dialog: ReactNode;
} {
  const { signOut } = useAuth();
  const [pending, setPending] = useState(false);
  const [ask, dialog] = useConfirm();
  const run = async (everywhere: boolean) => {
    if (pending) return;
    const unsent = getTotalPendingCount();
    if (unsent > 0) {
      // After a menu that held the button has let go of the focus.
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      const one = unsent === 1;
      const ok = await ask({
        title: `${unsent} scoring ${one ? "change has" : "changes have"} not been sent`,
        description: `${one ? "It stays" : "They stay"} on this device. Reconnect and open the match to send ${one ? "it" : "them"} before you sign out.`,
        cancelLabel: "Stay signed in",
        confirmLabel: "Sign out anyway",
        destructive: true,
      });
      if (!ok) return;
    }
    if (everywhere) {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      const ok = await ask({
        title: "Sign out on all devices?",
        description:
          "Every phone and computer signed in to your account is signed out within a minute, this one too. Anyone scoring on them has to sign in again.",
        cancelLabel: "Stay signed in",
        confirmLabel: "Sign out everywhere",
        destructive: true,
      });
      if (!ok) return;
    }
    try {
      setPending(true);
      await signOut({ everywhere });
    } catch (error) {
      console.error("Failed to sign out:", error);
      if (!everywhere) {
        window.location.reload();
        return;
      }
      toast.error("Could not sign out the other devices. Try again");
      setPending(false);
    }
  };
  return {
    signOut: () => run(false),
    signOutEverywhere: () => run(true),
    pending,
    dialog,
  };
}
