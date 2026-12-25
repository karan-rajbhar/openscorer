import { Trophy } from "lucide-react-native";
import { toast } from "@/bridge/toast";
import type { CupMatch } from "@/data/tournament";
import { Row } from "@/ui/list";
import { markFinal } from "~/app/tournaments/bracket-actions";
import type { useSend } from "./send";

interface MarkFinalOf extends ReturnType<typeof useSend> {
  tournamentId: string;
  /** What `finalByHand` found. */
  final: { match: CupMatch; marked: boolean };
  onClose: () => void;
}

/** Made with New match, a league's final counts in its table until somebody says what it is: in one tap, and back again. */
export function MarkFinal({ tournamentId, final: { match, marked }, busy, send, onClose }: MarkFinalOf) {
  const save = () => void send("final", () => markFinal(tournamentId, match.id, !marked), (_, there) => { toast.success(marked ? "The match counts in the table again" : "The table leaves the final out"); if (there) onClose(); });
  return (
    <Row
      testID="mark-final" icon={Trophy} title={marked ? "This is not the final" : "This is the final"} noteLines={0} disabled={busy !== null} onPress={save}
      note={busy === "final" ? "Saving" : `${match.team1.name} v ${match.team2.name}. ${marked ? "Count it in the table again" : "Leave it out of the table"}`}
    />
  );
}
