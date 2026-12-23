import type * as React from "react";
import { PageContainer } from "~/components/layout/page";
import { LoadingScreen, Skeleton } from "~/components/ui/skeleton";

/**
 * A club, team, tournament or player while it loads, shaped like its page
 * (`ProfileHeader`, the number tiles, the tabs, then `children`), so nothing
 * jumps when it arrives. `tiles`: false where the page has none above its
 * tabs.
 */
export function ProfileSkeleton({
  tiles = true,
  tabs = 4,
  children,
}: {
  tiles?: boolean;
  tabs?: number;
  children?: React.ReactNode;
}) {
  return (
    <LoadingScreen>
      <PageContainer stack={false}>
        {/* Phones: Back and the page's buttons. From md: the trail. */}
        <div className="mb-4 flex items-center justify-between gap-2">
          <Skeleton className="h-11 w-11 rounded-full md:h-10 md:w-56" />
          <Skeleton className="h-11 w-28 rounded-full md:hidden" />
        </div>
        <div className="@container/profile">
          <div className="flex items-start gap-4 @4xl/profile:items-center @4xl/profile:gap-5">
            <div className="min-w-0 flex-1 space-y-3">
              <Skeleton className="h-6 w-28 rounded-full @4xl/profile:hidden" />
              <Skeleton className="h-8 w-64 max-w-full" />
              <Skeleton className="h-4 w-full max-w-md" />
              <Skeleton className="h-4 w-40" />
            </div>
            <Skeleton className="h-20 w-20 shrink-0 rounded-full sm:h-24 sm:w-24 @4xl/profile:order-first @4xl/profile:h-18 @4xl/profile:w-18" />
            <Skeleton className="hidden h-9 w-72 shrink-0 rounded-full @4xl/profile:block" />
          </div>
        </div>
        <div className="mt-8 sm:mt-5">
          {tiles && (
            <div className="mb-3 grid grid-cols-4 gap-2 sm:mb-8 md:gap-3 lg:mb-5">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16 rounded-xl md:h-24 lg:h-12" />
              ))}
            </div>
          )}
          <div className="flex gap-1 overflow-hidden sm:gap-2">
            {Array.from({ length: tabs }, (_, i) => (
              <Skeleton
                key={i}
                className="h-11 w-24 shrink-0 rounded-full md:h-9"
              />
            ))}
          </div>
          <div className="mt-6">{children}</div>
        </div>
      </PageContainer>
    </LoadingScreen>
  );
}
