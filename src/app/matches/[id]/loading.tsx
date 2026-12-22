import { Skeleton, LoadingScreen } from "~/components/ui/skeleton";

/** What the server already knows of the match, for the first paint. */
export interface MatchPreview {
  sides: { name: string; score: string | null; overs: string | null }[];
  /** The result, the chase or the format. */
  footer: string;
}

/**
 * The match page before its data: the same shape, so nothing jumps. With
 * `preview` (the page's server read) the header shows the real score.
 */
export default function MatchDetailLoading({
  preview,
  creatorName,
}: { preview?: MatchPreview | null; creatorName?: string } = {}) {
  return (
    <LoadingScreen>
      <div className="-mx-4 -mt-5 min-h-screen sm:-mx-6 sm:-mt-8 lg:-mx-8">
        {/* Header */}
        <div className="container mx-auto px-4 pb-9 pt-3 sm:px-6 md:pb-4 md:pt-8">
          <div className="mx-auto max-w-3xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <Skeleton className="h-11 w-11 rounded-full" />
              <Skeleton className="h-5 w-40" />
              <div className="flex gap-2">
                <Skeleton className="h-11 w-11 rounded-full" />
                <Skeleton className="h-11 w-11 rounded-full" />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-20" />
            </div>
            {preview ? (
              // The server's own read of the match (the link preview's), in
              // the first HTML: the score before any script has run.
              <>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {preview.sides.map((side, i) => (
                    <div key={i} className="flex flex-col items-center gap-1.5 text-center">
                      <Skeleton className="h-10 w-10 rounded-full" />
                      <p className="line-clamp-2 text-sm font-semibold">{side.name}</p>
                      <p className="font-score text-xl font-bold tabular-nums">
                        {side.score ?? "–"}
                        {side.overs && (
                          <span className="ml-1 text-sm font-semibold text-muted-foreground">
                            ({side.overs})
                          </span>
                        )}
                      </p>
                    </div>
                  ))}
                </div>
                {preview.footer && (
                  <p className="mx-auto mt-3 max-w-md text-balance text-center text-sm font-medium">
                    {preview.footer}
                  </p>
                )}
                {creatorName && (
                  <p className="mt-2 break-words text-center text-xs text-muted-foreground">
                    Created by {creatorName}
                  </p>
                )}
              </>
            ) : (
              <>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {Array.from({ length: 2 }).map((_, i) => (
                  <div key={i} className="flex flex-col items-center gap-1.5">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-6 w-20" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                ))}
              </div>
              <Skeleton className="mx-auto mt-3 h-5 w-52" />
              </>
            )}
          </div>
        </div>

        {/* Tabs and content */}
        <div className="container mx-auto space-y-4 px-4 md:py-6">
          <div className="flex gap-1 pb-2 pt-1.5 sm:gap-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-11 flex-1 rounded-full md:h-9" />
            ))}
          </div>
          <Skeleton className="h-14 w-full rounded-2xl" />
          <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-4">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </LoadingScreen>
  );
}
