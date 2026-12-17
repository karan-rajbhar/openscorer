import { cardSurface } from "~/components/ds/card";
import { LoadingScreen, Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";

/**
 * The auction's screens while they load, in their own shapes: the screen's
 * bar and the tournament's name, the player on the block (who they are,
 * their photo, four figures, the bid), then the teams and their purses.
 */
export default function AuctionLoading() {
  return (
    <LoadingScreen className="mx-auto max-w-2xl space-y-4">
      <div className="flex h-11 items-center justify-between gap-2">
        <Skeleton className="h-11 w-11 rounded-full" />
        <Skeleton className="h-5 w-24" />
        <span className="w-11" />
      </div>
      <Skeleton className="mx-auto h-4 w-40" />
      <Skeleton className="h-6 w-56 max-w-full rounded-full" />

      <div className={cn(cardSurface, "space-y-4 p-4 sm:p-5")}>
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-48 max-w-full" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-40 max-w-full" />
          </div>
          <Skeleton className="h-20 w-20 shrink-0 rounded-full sm:h-24 sm:w-24" />
        </div>
        <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
        <div className="space-y-2 border-t border-border pt-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-9 w-40" />
        </div>
      </div>

      <Skeleton className="h-5 w-20" />
      <div className={cn(cardSurface, "divide-y divide-border")}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex min-h-14 items-center gap-3 px-4 py-3">
            <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-32 max-w-full" />
              <Skeleton className="h-3 w-48 max-w-full" />
            </div>
            <Skeleton className="h-4 w-16 shrink-0" />
          </div>
        ))}
      </div>
    </LoadingScreen>
  );
}
