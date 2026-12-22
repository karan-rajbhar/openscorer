import { router } from "expo-router";
import { SearchX } from "lucide-react-native";
import { Empty } from "@/ui/states";
import { Screen } from "@/ui/screen";

export default function NotFound() {
  return (
    <Screen>
      <Empty icon={SearchX} title="This page does not exist" note="It may have been removed, or the link is wrong." action="Go home" onAction={() => router.replace("/")} />
    </Screen>
  );
}
