import { ProfileSkeleton } from "~/components/layout/profile-skeleton";
import { Skeleton } from "~/components/ui/skeleton";

/** A tournament while it loads: its header, then the points table. */
export default function TournamentDetailLoading() {
  return (
    <ProfileSkeleton tabs={5}>
      <Skeleton className="h-80 rounded-2xl" />
    </ProfileSkeleton>
  );
}
