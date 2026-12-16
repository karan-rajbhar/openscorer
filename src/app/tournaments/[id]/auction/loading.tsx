import { LoadingScreen, Skeleton } from "~/components/ui/skeleton";

/** The auction's pages: a player card over a list, not the points table. */
export default function AuctionLoading() {
  return (
    <LoadingScreen className="mx-auto max-w-2xl space-y-4">
      <Skeleton className="mx-auto h-6 w-48" />
      <Skeleton className="h-44 w-full rounded-xl" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
      <Skeleton className="h-56 w-full rounded-xl" />
    </LoadingScreen>
  );
}
