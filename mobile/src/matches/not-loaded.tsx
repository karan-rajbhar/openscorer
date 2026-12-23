import { CloudOff, RotateCw } from "lucide-react-native";
import { List, Row } from "@/ui/list";
import { whyFailed } from "@/ui/load-state";
import { useColors } from "@/ui/theme";

/** One of several lists did not come: said in its place, while the others stay. */
export function NotLoaded({ what, error, onRetry }: { what: string; error: unknown; onRetry: () => void }) {
  const colors = useColors();
  return (
    <List>
      {/* While it tries again by itself there is no error: that is no mistake of ours. */}
      <Row icon={CloudOff} title={`Could not load ${what}`} note={whyFailed(error ?? "offline")} onPress={onRetry} end={<RotateCw size={18} color={colors.mutedText} />} />
    </List>
  );
}
