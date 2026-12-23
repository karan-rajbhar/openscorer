import { ProfileSkeleton } from "~/components/layout/profile-skeleton";
import { MatchCardSkeleton } from "~/components/ui/skeleton";

/** A team while it loads: its header, then its matches. */
export default function TeamDetailLoading() {
  return (
    <ProfileSkeleton tabs={3}>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <MatchCardSkeleton />
        <MatchCardSkeleton />
        <MatchCardSkeleton />
      </div>
    </ProfileSkeleton>
  );
}
