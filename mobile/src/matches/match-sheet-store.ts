import { useEffect } from "react";
import { create } from "zustand";
import { play } from "@/bridge/haptics";
import type { Whom } from "~/lib/blocks/words";
import type { Match } from "~/lib/match-types";
import { STEPS, type Step } from "./more";

interface Shown {
  open: boolean;
  /** Stays while the sheet slides away. */
  match: Match | null;
  /** `menu`: a match held under the finger; `more`: "⋯" on its page, and the steps from there; `picture`: the score as one; `award`: the player of the match; `block`: after a report, whoever made it. */
  view: "menu" | "more" | Step | "picture" | "award" | "block";
  /** Whom `block` asks about. */
  whom: Whom | null;
  /** The club that step begins with when "Add this match to your club?" opened it; null from "⋯". */
  club: string | null;
  /** A step waits for the server's answer. */
  busy: boolean;
  /** The match whose scorers are open, once this one is closed: the scoring page's sheet, on that match's page. */
  scorers: string | null;
}

/** One sheet for every match on every page: `<MatchSheet />`, in the root layout. */
export const useMatchSheet = create<Shown>(() => ({ open: false, match: null, view: "menu", whom: null, club: null, busy: false, scorers: null }));

export const isStep = (view: Shown["view"]): view is Step => (STEPS as readonly string[]).includes(view);

export const openShare = (match: Match): void => useMatchSheet.setState({ open: true, match, view: "picture" });
export const openAward = (match: Match): void => useMatchSheet.setState({ open: true, match, view: "award" });
export const openMore = (match: Match): void => useMatchSheet.setState({ open: true, match, view: "more", club: null });
export const openClub = (match: Match, club: string): void => useMatchSheet.setState({ open: true, match, view: "club", club });
export const showStep = (view: Step): void => useMatchSheet.setState({ view });
export const showBlock = (whom: Whom): void => useMatchSheet.setState({ view: "block", whom });
export const closeMatchSheet = (): void => useMatchSheet.setState({ open: false });
export const openScorers = (match: Match): void => useMatchSheet.setState({ open: false, scorers: match.id });

/** For the page of a match: whether its scorers are open. They wait while another page lies over it, and go with it. */
export function useScorersOpen(match: string): boolean {
  useEffect(() => () => useMatchSheet.setState(({ scorers }) => (scorers === match ? { scorers: null } : {})), [match]);
  return useMatchSheet((s) => s.scorers === match);
}

/** The cross, back or a pull down: from a step to where it came from, else away. What is being sent is waited for. */
export const leaveMatchSheet = (): void =>
  useMatchSheet.setState(({ view, busy, club }) => (busy ? {} : isStep(view) && !club ? { view: "more" } : { open: false }));

export function openMatchMenu(match: Match): void {
  play("held");
  useMatchSheet.setState({ open: true, match, view: "menu" });
}
