import { router } from "expo-router";
import { Lock } from "lucide-react-native";
import { List, Row } from "@/ui/list";

/** Why nothing can be changed just now (`whyNotNow`). A tap leads to where that is dealt with. */
export const NotNow = ({ id, why }: { id: string; why: string | null }) =>
  why ? <List><Row testID="why-not" icon={Lock} title={why} titleLines={0} onPress={() => router.dismissTo(`/tournaments/${id}/auction/run`)} /></List> : null;
