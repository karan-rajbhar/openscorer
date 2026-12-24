import { useState } from "react";
import { toast } from "@/bridge/toast";
import { go } from "@/ui/go";
import { useAuth } from "~/lib/auth";
import { getTotalPendingCount } from "~/lib/offline-queue";

/** Out of this account and on to the sign-in page, for who has to be somebody else here. */
export function useOtherAccount(signIn = "/sign-in") {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const change = async () => {
    // Once out of this account they could not get into any other.
    if (!navigator.onLine) return void toast.error("Signing in needs a connection. Try again once it is back.");
    // Settings says what becomes of balls that are not sent yet, before anybody leaves.
    if (getTotalPendingCount() > 0) {
      toast.info("Some balls are not sent yet", { description: "Open that match with internet first, or sign out here." });
      return go("/settings");
    }
    setBusy(true);
    try {
      await signOut();
      go(signIn);
    } catch {
      toast.error("Signing out did not work. Check your connection and try again.");
    }
    setBusy(false);
  };
  return { change, busy };
}
