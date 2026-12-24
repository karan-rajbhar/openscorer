import { useLocalSearchParams } from "expo-router";
import { CategoryPlayers } from "@/auction/setup/category-players";
import { SetupPage } from "@/auction/setup/page";

export default function CategoryPlayersPage() {
  const { category = "" } = useLocalSearchParams<{ category?: string }>();
  return <SetupPage title="Choose players">{(now) => <CategoryPlayers now={now} category={category} />}</SetupPage>;
}
