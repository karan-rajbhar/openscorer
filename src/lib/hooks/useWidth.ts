"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/**
 * The width an element has been given, kept current; null until measured,
 * which is before anything is painted. For a layout that depends on its own
 * room, not the screen's (the sidebar folds).
 */
export function useWidth<T extends HTMLElement>(): [
  RefObject<T | null>,
  number | null,
] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.round(entry.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}
