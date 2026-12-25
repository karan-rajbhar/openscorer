/**
 * Who said yes to the terms on this device. `accepting.ts` asks and tells the
 * server; this much is apart, as signing in needs it and no server.
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { TERMS_VERSION } from "./text";

interface Accepted {
  /** Who said yes last, and to which version. */
  uid: string | null;
  version: number;
  /** The server knows it too. */
  told: boolean;
  /** When they said yes here, or last tapped OK under the rules in short. */
  since: number;
  /** Who has not, says the server. */
  missing: string | null;
  /** Closed without an answer: Home does not ask again on this visit. */
  away: boolean;
}

export const useAccepted = create<Accepted>()(
  persist(
    (): Accepted => ({
      uid: null,
      version: 0,
      told: false,
      since: 0,
      missing: null,
      away: false,
    }),
    {
      name: "openscorer-terms",
      partialize: ({ uid, version, told, since }) => ({
        uid,
        version,
        told,
        since,
      }),
      version: 1,
      // A yes from before that was counted: from today on.
      migrate: (kept) => ({ ...(kept as Accepted), since: Date.now() }),
      storage: createJSONStorage(() =>
        typeof window !== "undefined" ? window.localStorage : ({} as Storage),
      ),
    },
  ),
);

export function keep(now: Partial<Accepted>): void {
  try {
    useAccepted.setState(now);
  } catch {
    // The device is full: it holds for this visit, and the server is told.
  }
}

export const saidYes = ({ uid, version }: Accepted, who: string): boolean =>
  uid === who && version >= TERMS_VERSION;

/** By signing in on one of our pages, as the line there says, or when asked. */
export function accept(uid: string): void {
  if (saidYes(useAccepted.getState(), uid)) return;
  keep({ uid, version: TERMS_VERSION, told: false, since: Date.now() });
}
