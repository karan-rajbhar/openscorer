"use client";

import { createContext, useContext, useLayoutEffect, useState, type RefObject } from "react";

/** The sheet of a card for what stands on it: how wide it is between its margins, and how far a strip has to reach out to come to its edges. */
export interface Sheet {
  width: number;
  before: number;
  after: number;
  /** Over the first and under the last thing on it. */
  head: number;
  foot: number;
}

export const SheetContext = createContext<Sheet>({ width: 0, before: 0, after: 0, head: 0, foot: 0 });

/** What stands in a lower third: on ink beside the figure, with its note; or in the pearl under it, so wide. Null: on a card. */
export const RowContext = createContext<{ note: string | null; ink: boolean; width: number } | null>(null);

/** Where something is in its parent, and how large; told again when that changes. */
export function useBox(ref: RefObject<HTMLElement | null>, first = { x: 0, w: 0, h: 0 }) {
  const [box, setBox] = useState(first);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const next = { x: el.offsetLeft, w: el.offsetWidth, h: el.offsetHeight };
      setBox((now) => (now.x === next.x && now.w === next.w && now.h === next.h ? now : next));
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [ref]);
  return box;
}

/** How far a row reaches: to the sheet's edges, or only a little out of its half of it. */
export function useReach(ref: RefObject<HTMLElement | null>) {
  const sheet = useContext(SheetContext);
  const { x, w } = useBox(ref, { x: 0, w: sheet.width, h: 0 });
  const [left, right] = [x < 8, x + w > sheet.width - 8];
  return { width: w, left, right, before: left ? sheet.before : 20, after: right ? sheet.after : 26, head: sheet.head, foot: sheet.foot };
}

const SQUEEZE = [96, 90, 84, 78, 75, 75, 75, 75] as const;

/**
 * Several things on one line that is too short for them: narrower letters,
 * then smaller ones (`--k`; nothing gets under the size its own style ends at).
 */
export function useSqueeze(ref: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      for (const [i, stretch] of SQUEEZE.entries()) {
        el.style.fontStretch = `${stretch}%`;
        el.style.setProperty("--k", String(1 - 0.08 * Math.max(0, i - 4)));
        if (el.scrollWidth <= el.clientWidth) return;
      }
    };
    fit();
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    watcher?.observe(el);
    document.fonts?.addEventListener?.("loadingdone", fit);
    return () => {
      watcher?.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", fit);
    };
  }, [ref, key]);
}
