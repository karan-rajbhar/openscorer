import Link from "next/link";
import { FORMER_PLAYER } from "~/lib/former-player";
import { cn } from "~/lib/utils";

/**
 * A player's name, opening their profile when there is one: plain text
 * without an `href`, or for somebody who deleted their account, so a name
 * that cannot be linked reads the same. Not
 * prefetched: a scorecard lists every player and fetched each page again and
 * again while open (1,638 fetches in a match day, 18 of them real visits).
 */
export function PlayerLink({
  name,
  href,
  className,
  stretch = false,
}: {
  name: string;
  href?: string;
  className?: string;
  /**
   * The link takes the taps of the nearest `relative` parent (its row or
   * cell), not just the 17 px of its text. Not where the parent has taps
   * of its own.
   */
  stretch?: boolean;
}) {
  if (!href || name === FORMER_PLAYER) return <>{name}</>;
  return (
    <Link
      href={href}
      prefetch={false}
      className={cn(
        "rounded-sm underline-offset-2 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
        stretch && "before:absolute before:inset-0 before:content-['']",
        className,
      )}
    >
      {name}
    </Link>
  );
}
