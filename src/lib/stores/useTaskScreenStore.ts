import { useEffect } from "react";
import { create } from "zustand";

/**
 * A screen that is a task for some people, some of the time: an owner's
 * auction board while the bidding runs, its Bid docked at the bottom where
 * the phone tab bar would sit. While any screen holds it, the shell shows
 * no tab bar, as on a task path (`isTaskPath`). Counted, so two holders
 * never release each other.
 */
interface TaskScreenState {
  held: number;
  hold: () => void;
  release: () => void;
}

export const useTaskScreenStore = create<TaskScreenState>((set) => ({
  held: 0,
  hold: () => set((s) => ({ held: s.held + 1 })),
  release: () => set((s) => ({ held: Math.max(0, s.held - 1) })),
}));

/** While `active`, the phone tab bar steps aside: the screen is a task. */
export function useTaskScreen(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const { hold, release } = useTaskScreenStore.getState();
    hold();
    return release;
  }, [active]);
}
