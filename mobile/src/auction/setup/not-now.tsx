import { router } from "expo-router";
import { Lock } from "lucide-react-native";
import { List, Row } from "@/ui/list";

/** Why nothing can be changed just now (`whyNotNow`); `note`: what can. A tap leads to where that is dealt with. */
export const NotNow = ({ id, why, note }: { id: string; why: string | null; note?: string | null }) =>
  why ? <List><Row testID="why-not" icon={Lock} title={why} titleLines={0} note={note} noteLines={0} onPress={() => router.dismissTo(`/tournaments/${id}/auction/run`)} /></List> : null;
