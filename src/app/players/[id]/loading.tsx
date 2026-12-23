import { ProfileSkeleton } from "~/components/layout/profile-skeleton";
import { Skeleton } from "~/components/ui/skeleton";

/** A player while they load: their header, the tabs, then the figures. */
export default function PlayerDetailLoading() {
  return (
    <ProfileSkeleton tiles={false} tabs={5}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="mt-6 h-48 rounded-2xl" />
    </ProfileSkeleton>
  );
}
