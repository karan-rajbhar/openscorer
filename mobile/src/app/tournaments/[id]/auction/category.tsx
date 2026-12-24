import { useLocalSearchParams } from "expo-router";
import { Category } from "@/auction/setup/category";
import { SetupPage } from "@/auction/setup/page";

export default function CategoryPage() {
  const { category = "" } = useLocalSearchParams<{ category?: string }>();
  return <SetupPage title="Category">{(now) => <Category now={now} category={category} />}</SetupPage>;
}
