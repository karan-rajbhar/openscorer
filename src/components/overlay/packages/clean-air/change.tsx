"use client";

import { useContext, useState, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { MotionPreferenceContext, motionAllowed } from "../motion";

/** Whether something may move inside of a piece: not in a preview for somebody who wants it still. */
export const useMoves = () => motionAllowed(useContext(MotionPreferenceContext).respectReducedMotion);

interface Shown {
  no: number;
  id: string;
  node: ReactNode;
}

/**
 * One thing that takes another's place: a new `id` comes in while the last
 * one goes, as it was drawn last. `comes` and `goes` are classes with an
 * animation; the last one is hidden where it has none, and taken away when it
 * has ended. What is there from the beginning just stands.
 */
export function Change({ id, className, comes, goes, children }: { id: string; className?: string; comes: string; goes: string; children: ReactNode }) {
  const moves = useMoves() && typeof Element !== "undefined" && "animate" in Element.prototype;
  const [{ now, last }, setShown] = useState<{ now: Shown; last: Shown | null }>({ now: { no: 0, id, node: children }, last: null });
  if (now.id !== id) setShown({ now: { no: now.no + 1, id, node: children }, last: moves ? now : null });
  else if (now.node !== children) setShown({ now: { ...now, node: children }, last });
  return (
    <>
      {last && (
        <span key={last.no} aria-hidden="true" className={cn(className, goes)} onAnimationEnd={(e) => e.target === e.currentTarget && setShown((s) => ({ ...s, last: null }))}>
          {last.node}
        </span>
      )}
      <span key={now.no} className={cn(className, now.no > 0 && comes)}>
        {now.node}
      </span>
    </>
  );
}
