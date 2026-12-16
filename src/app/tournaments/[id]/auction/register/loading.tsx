import { cardSurface } from "~/components/ds/card";
import { LoadingScreen, Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";

/** The registration form while it loads: a title over a card of fields. */
export default function AuctionRegisterLoading() {
  return (
    <LoadingScreen className="mx-auto max-w-2xl space-y-4">
      <div className="flex h-11 items-center justify-between gap-2">
        <Skeleton className="h-11 w-11 rounded-full" />
        <Skeleton className="h-5 w-48" />
        <span className="w-11" />
      </div>
      <Skeleton className="mx-auto h-4 w-40" />
      <div className={cn(cardSurface, "space-y-5 p-4 sm:p-6")}>
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-4/5" />
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-10 w-24 rounded-full" />
            <Skeleton className="h-10 w-20 rounded-full" />
            <Skeleton className="h-10 w-20 rounded-full" />
            <Skeleton className="h-10 w-28 rounded-full" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-11 w-full rounded-full sm:w-28" />
      </div>
    </LoadingScreen>
  );
}
