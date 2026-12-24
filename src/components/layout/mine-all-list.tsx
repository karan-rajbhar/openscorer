"use client";

import { useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSwipeTabs } from "~/lib/hooks/useSwipeTabs";
import { cn } from "~/lib/utils";

const VIEWS = ["mine", "all"] as const;

/** The list under a `MineAllSwitch`: a finger along it opens the other one. */
export function MineAllList({
  enabled,
  view,
  mine,
  all,
  children,
}: {
  /** Not for a visitor, who has none of their own. */
  enabled: boolean;
  view: "mine" | "all";
  /** Where the switch leads for each. */
  mine: string;
  all: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [going, startGoing] = useTransition();
  const swipe = useSwipeTabs({
    tabs: VIEWS,
    value: view,
    enabled: enabled && !going,
    onChange: (to) => startGoing(() => router.push(to === "mine" ? mine : all)),
  });
  return (
    <div
      {...swipe}
      aria-busy={going || undefined}
      className={cn(
        // With little in it, a finger under it turns it too.
        "touch-pan-y touch-pinch-zoom space-y-6 transition-opacity max-md:min-h-[60svh] sm:space-y-8",
        going && "opacity-50",
      )}
    >
      {children}
    </div>
  );
}
