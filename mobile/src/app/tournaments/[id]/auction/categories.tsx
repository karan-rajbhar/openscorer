import { SetupPage } from "@/auction/setup/page";
import { Categories } from "@/auction/setup/categories";
import { PART_TITLE } from "@/auction/setup/words";

export default function CategoriesPage() {
  return <SetupPage title={PART_TITLE.categories}>{(now) => <Categories now={now} />}</SetupPage>;
}
