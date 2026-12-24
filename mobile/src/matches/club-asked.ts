import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/** More than a season of them. */
const KEPT = 50;

/** Finished matches whose scorer was asked if they belong to a club and has answered, on this phone only. */
const useStore = create<{ ids: string[] }>()(persist(() => ({ ids: [] as string[] }), { name: "openscorer-club-asked", storage: createJSONStorage(() => localStorage) }));

export const useClubAnswered = (matchId: string): boolean => useStore((s) => s.ids.includes(matchId));

/** It is no club match, or its club was chosen. */
export function clubAnswered(matchId: string): void {
  try {
    useStore.setState(({ ids }) => ({ ids: [matchId, ...ids.filter((id) => id !== matchId)].slice(0, KEPT) }));
  } catch {
    // The phone is full: known until the app is closed.
  }
}
