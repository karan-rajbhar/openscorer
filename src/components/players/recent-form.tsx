import Link from "next/link";
import { Card, CardHeader } from "~/components/ds/card";
import { LocalDate } from "~/components/ds/local-date";
import {
  recentBatting,
  recentBowling,
  type FormBatting,
  type FormBowling,
  type FormEntry,
} from "~/lib/recent-form";
import { cn } from "~/lib/utils";

function Strip({
  label,
  entries,
  half,
}: {
  label: string;
  entries: FormEntry[];
  /** The other discipline stands beside it where there is room. */
  half: boolean;
}) {
  if (entries.length === 0) return null;
  return (
    <section aria-label={label} className="min-w-0">
      <h4 className="text-sm font-semibold text-foreground">{label}</h4>
      <ul
        className={cn(
          "mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5",
          half && "@4xl/form:grid-cols-3",
        )}
      >
        {entries.map((e, i) => (
          <li key={`${e.matchId}-${i}`} className="min-w-0">
            <Link
              href={`/matches/${e.matchId}`}
              className="block rounded-xl bg-muted p-3 transition-colors hover:bg-accent"
            >
              <span
                className={cn(
                  "block font-score text-xl font-semibold tabular-nums",
                  e.notable ? "text-success" : "text-foreground",
                )}
              >
                {e.figure}
              </span>
              <span className="block text-xs text-muted-foreground">
                {e.detail}
              </span>
              {(e.playedAt || e.matchTitle) && (
                <span className="mt-1 block truncate text-xs text-muted-foreground">
                  {e.playedAt ? (
                    <LocalDate value={e.playedAt} format="card" />
                  ) : (
                    e.matchTitle
                  )}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The last five innings with the bat and the ball, newest first. */
export function RecentForm({
  batting,
  bowling,
}: {
  batting: readonly FormBatting[];
  bowling: readonly FormBowling[];
}) {
  const bat = recentBatting(batting);
  const bowl = recentBowling(bowling);
  if (bat.length === 0 && bowl.length === 0) return null;
  const both = bat.length > 0 && bowl.length > 0;
  return (
    <Card className="@container/form">
      <CardHeader
        title="Recent form"
        description="Latest completed innings, newest first. * is not out."
        className="pb-3"
      />
      <div
        className={cn(
          "space-y-4 px-4 pb-4 sm:px-5 sm:pb-5",
          both &&
            "@4xl/form:grid @4xl/form:grid-cols-2 @4xl/form:gap-6 @4xl/form:space-y-0",
        )}
      >
        <Strip label="Batting" entries={bat} half={both} />
        <Strip label="Bowling" entries={bowl} half={both} />
      </div>
    </Card>
  );
}
