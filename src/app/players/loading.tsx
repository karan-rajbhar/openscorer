import { PageContainer } from "~/components/layout/page";
import {
  PageHeaderSkeleton,
  Skeleton,
  LoadingScreen,
} from "~/components/ui/skeleton";

export default function PlayersLoading() {
  return (
    <LoadingScreen>
      <PageContainer>
        <PageHeaderSkeleton action={false} />
        <Skeleton className="h-10 w-full max-w-md rounded-lg" />
        {/* One card of rows, two or three across, as the list. */}
        <Skeleton className="h-[38rem] rounded-2xl" />
      </PageContainer>
    </LoadingScreen>
  );
}
