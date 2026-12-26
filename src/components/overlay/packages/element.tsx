"use client";

/**
 * One thing on the picture, drawn by the stage's look with that look's
 * motion:
 *
 * - {@link OverlayElement}: one element, while it is `present`: an enter
 *   transition when it comes, an exit before it leaves (it stays mounted
 *   until that has played), an update whenever its `motionKey` changes.
 * - {@link OnAir}: one place on the picture that holds one graphic at a
 *   time: what is there leaves before the next one comes.
 */

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import type { Graphic } from "../graphics";
import { MotionPreferenceContext, playMotion } from "./motion";
import type {
  ElementMotion,
  OverlayElementId,
  OverlayElementProps,
  PackageElements,
} from "./types";

export interface OverlayStageContextValue {
  elements: PackageElements;
  motion: Partial<Record<OverlayElementId, ElementMotion>>;
}

/** The stage's look; null where there is none (an auction's big screen). */
export const OverlayStageContext =
  createContext<OverlayStageContextValue | null>(null);

/** Stacking of the canvas's layers. */
const LAYER: Partial<Record<OverlayElementId, number>> = {
  scoreBug: 20,
  sponsors: 20,
  ticker: 20,
  sting: 50,
};

const DEFAULT_LAYER = 40;
const NO_MOTION: ElementMotion = {};

interface OverlayElementArgs<E extends OverlayElementId> {
  id: E;
  /** On air. Off with an exit motion: kept until the exit has played. */
  present: boolean;
  /** Needed while present; the last ones are kept for the exit. */
  props?: OverlayElementProps[E];
  /** A change while on air plays the element's update motion. */
  motionKey?: string | number | null;
  /** It has left the picture. */
  onGone?: () => void;
}

export function OverlayElement<E extends OverlayElementId>({
  id,
  present,
  props,
  motionKey = null,
  onGone,
}: OverlayElementArgs<E>) {
  const stage = useContext(OverlayStageContext);
  const { respectReducedMotion } = useContext(MotionPreferenceContext);
  const Comp = stage?.elements[id] as
    | ComponentType<OverlayElementProps[E]>
    | undefined;
  const spec = stage?.motion[id] ?? NO_MOTION;
  const ref = useRef<HTMLDivElement>(null);
  // Mounted from the moment it is on air until its exit has played.
  const [mounted, setMounted] = useState(present && !!props);
  const [shown, setShown] = useState(props);
  if (present && props && !mounted) setMounted(true);
  if (present && props && props !== shown) setShown(props);

  // Enter on mount (the layout effect: before the first paint). What changed
  // while it was off air is no update.
  const lastKey = useRef(motionKey);
  useLayoutEffect(() => {
    if (!mounted) return;
    lastKey.current = motionKey;
    playMotion(ref.current, spec.enter, respectReducedMotion);
    // Only when it mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  // Update while on air.
  useEffect(() => {
    if (!mounted || !present || lastKey.current === motionKey) return;
    lastKey.current = motionKey;
    playMotion(ref.current, spec.update, respectReducedMotion);
  }, [motionKey, mounted, present, spec.update, respectReducedMotion]);

  // Exit, then unmount.
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  useEffect(() => {
    if (present || !mounted) return;
    const leave = () => {
      setMounted(false);
      gone.current?.();
    };
    const anim = playMotion(ref.current, spec.exit, respectReducedMotion);
    if (anim) {
      let done = false;
      anim.onfinish = () => {
        done = true;
        leave();
      };
      return () => {
        if (!done) anim.cancel();
      };
    }
    const t = setTimeout(leave, 0);
    return () => clearTimeout(t);
  }, [present, mounted, spec.exit, respectReducedMotion]);

  if (!Comp || !mounted || !shown) return null;
  return (
    <div
      ref={ref}
      data-element={id}
      className="pointer-events-none fixed inset-0"
      style={{ zIndex: LAYER[id] ?? DEFAULT_LAYER }}
    >
      <Comp {...shown} />
    </div>
  );
}

/**
 * One place on the picture. Another graphic (another `key`) waits until the
 * one there has left; the same one with new props is redrawn as it stands.
 */
export function OnAir({
  graphic,
  motionKey,
}: {
  graphic: Graphic | null;
  motionKey?: string | number | null;
}) {
  const [here, setHere] = useState(graphic);
  if (!here && graphic) setHere(graphic);
  if (!here) return null;
  const stays = graphic?.key === here.key;
  return (
    <OverlayElement
      key={here.key}
      id={here.element}
      present={stays}
      props={stays ? graphic!.props : undefined}
      motionKey={motionKey}
      onGone={() => setHere(null)}
    />
  );
}
