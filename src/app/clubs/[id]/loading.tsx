import { ProfileSkeleton } from "~/components/layout/profile-skeleton";
import { Skeleton } from "~/components/ui/skeleton";

/** A club while it loads: its header, then the teams. */
export default function ClubDetailLoading() {
  return (
    <ProfileSkeleton tabs={6}>
      <Skeleton className="mb-4 h-6 w-32" />
      <Skeleton className="h-36 rounded-2xl" />
    </ProfileSkeleton>
  );
}
