"use client";

/**
 * Shared pieces of the auction's big screen: the look a package asks for
 * (quiet or broadcast), a team's crest, the header-and-body card the
 * tables sit in, and the motion of things coming on and going off. All in
 * the overlay's palette (`OV`), so every package repaints them.
 */

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import type { AuctionTeam } from "~/lib/auction/types";
import { cn } from "~/lib/utils";
import { OV } from "../overlay-kit";
import { readableTextOn } from "../overlay-themes";
import { MotionPreferenceContext, playMotion } from "../packages/motion";
import { CrestSlot } from "../packages/shared/slots";
import type { MotionSpec } from "../packages/types";
import { crestCodeOf, rem, teamColourOf } from "./view-model";

export type Look = "plain" | "broadcast";

/** The package's kind: plain packages stay quiet, broadcast ones do not. */
export const LookContext = createContext<Look>("plain");

export const useLook = () => useContext(LookContext);

/** Names and titles: sentence case and semibold, or broadcast caps. */
export function useHeading(): string {
  return useLook() === "broadcast"
    ? "font-bold uppercase tracking-wide"
    : "font-semibold";
}

/**
 * A team's crest: its logo, else three letters of its short name on its
 * own colour (the theme's second tone when it has none), as team crests
 * read everywhere in the app (`crestCodeOf`). A logo fills the badge edge
 * to edge on white: padding would show the colour behind as a frame, and a
 * see-through logo would fill with it.
 */
export function TeamCrest({
  team,
  className,
  textClassName,
  style,
}: {
  team: AuctionTeam;
  className?: string;
  textClassName?: string;
  style?: CSSProperties;
}) {
  const colour = teamColourOf(team);
  return (
    <CrestSlot
      logo={team.logo_url}
      code={crestCodeOf(team)}
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-md",
        !colour && OV.panel,
        "has-[img]:bg-white!",
        className,
      )}
      style={{
        ...(colour
          ? { background: colour, color: readableTextOn(colour) }
          : {}),
        ...style,
      }}
      imgClassName="h-full w-full bg-white object-contain"
      textClassName={cn("font-semibold leading-none", textClassName)}
    />
  );
}

function BoardHeader({
  title,
  eyebrow,
  aside,
  headerPx,
  compact,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  aside?: ReactNode;
  headerPx: number;
  compact: boolean;
}) {
  const heading = useHeading();
  const above = eyebrow && (
    <p
      className={cn(
        "min-w-0 truncate text-[1.5rem] font-medium leading-tight",
        OV.barMuted,
      )}
    >
      {eyebrow}
    </p>
  );
  return (
    <header
      style={{ height: headerPx }}
      className={cn(
        "flex shrink-0 items-center justify-between gap-8 border-b px-8",
        OV.bar,
        OV.cardLine,
      )}
    >
      <div className={cn("min-w-0", compact && "flex items-baseline gap-4")}>
        {!compact && above}
        <h2
          className={cn(
            "leading-tight",
            compact ? "shrink-0" : "truncate",
            heading,
          )}
          style={{ fontSize: rem(compact ? 30 : 40) }}
        >
          {title}
        </h2>
        {compact && above}
      </div>
      {aside && (
        <p
          className={cn(
            "shrink-0 text-right text-[1.625rem] font-medium tabular-nums",
            OV.barMuted,
          )}
        >
          {aside}
        </p>
      )}
    </header>
  );
}

/**
 * A card with a header in the bar colours, `headerPx` tall so what is
 * under it can be measured, and a body in the card colours. `compact`
 * puts the title and what it belongs to on one line.
 */
export function BoardShell({
  title,
  eyebrow,
  aside,
  headerPx,
  compact = false,
  className,
  bodyClassName,
  bodyStyle,
  children,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  aside?: ReactNode;
  headerPx: number;
  compact?: boolean;
  className?: string;
  bodyClassName?: string;
  bodyStyle?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex w-full flex-col overflow-hidden rounded-lg",
        OV.shadow,
        className,
      )}
    >
      <BoardHeader
        title={title}
        eyebrow={eyebrow}
        aside={aside}
        headerPx={headerPx}
        compact={compact}
      />
      <div
        className={cn("min-h-0 flex-1", OV.card, bodyClassName)}
        style={bodyStyle}
      >
        {children}
      </div>
    </section>
  );
}

/** A view coming on: plays `spec` once, when it mounts. */
export function Enter({
  spec,
  className,
  children,
  ...rest
}: {
  spec: MotionSpec;
  className?: string;
  children: ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const { respectReducedMotion } = useContext(MotionPreferenceContext);
  useLayoutEffect(() => {
    playMotion(ref.current, spec, respectReducedMotion);
    // Only when it mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} className={className} {...rest}>
      {children}
    </div>
  );
}

/**
 * Something on air while `item` is set: each new one plays `enter`, and
 * the last stays mounted (`shown`) until `exit` has played, as the
 * overlay's elements do.
 */
export function usePresence<T>(
  item: T | null,
  motion: { enter: MotionSpec; exit: MotionSpec },
): { ref: RefObject<HTMLDivElement | null>; shown: T | null } {
  const { respectReducedMotion } = useContext(MotionPreferenceContext);
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<T | null>(item);
  if (item !== null && item !== shown) setShown(item);
  const present = item !== null;
  const mounted = shown !== null;

  useLayoutEffect(() => {
    if (item !== null) {
      playMotion(ref.current, motion.enter, respectReducedMotion);
    }
  }, [item, motion.enter, respectReducedMotion]);

  useEffect(() => {
    if (present || !mounted) return;
    const anim = playMotion(ref.current, motion.exit, respectReducedMotion);
    if (anim) {
      let done = false;
      anim.onfinish = () => {
        done = true;
        setShown(null);
      };
      return () => {
        if (!done) anim.cancel();
      };
    }
    const timer = setTimeout(() => setShown(null), 0);
    return () => clearTimeout(timer);
  }, [present, mounted, motion.exit, respectReducedMotion]);

  return { ref, shown };
}
