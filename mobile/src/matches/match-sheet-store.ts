import { create } from "zustand";
import { play } from "@/bridge/haptics";
import type { Match } from "~/lib/match-types";

interface Shown {
  open: boolean;
  /** Stays while the sheet slides away. */
  match: Match | null;
  /** `picture`: the score as one; `award`: the player of the match. */
  view: "menu" | "picture" | "award";
}

/** One sheet for every match on every page: `<MatchSheet />`, in the root layout. */
export const useMatchSheet = create<Shown>(() => ({ open: false, match: null, view: "menu" }));

export const openShare = (match: Match): void => useMatchSheet.setState({ open: true, match, view: "picture" });
export const openAward = (match: Match): void => useMatchSheet.setState({ open: true, match, view: "award" });
export const closeMatchSheet = (): void => useMatchSheet.setState({ open: false });

export function openMatchMenu(match: Match): void {
  play("press");
  useMatchSheet.setState({ open: true, match, view: "menu" });
}
