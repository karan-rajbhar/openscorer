import { ListPageSkeleton } from "~/components/ui/list-page-skeleton";

export default function DeleteAccountLoading() {
  return <ListPageSkeleton sections={[4, 2]} />;
}
