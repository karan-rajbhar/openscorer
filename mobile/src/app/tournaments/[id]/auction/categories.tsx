import { SetupPage } from "@/auction/setup/page";
import { Categories } from "@/auction/setup/categories";

export default function CategoriesPage() {
  return <SetupPage>{(now) => <Categories now={now} />}</SetupPage>;
}
