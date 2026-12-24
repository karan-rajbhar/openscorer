import { Flag } from "lucide-react-native";
import { BlockRow } from "@/blocks/block-view";
import { reportShown, type ReportStep } from "@/reports/report-view";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import type { Whom } from "~/lib/blocks/words";
import { reportTitle } from "~/lib/reports/words";

export type PlayerView = { at: "menu" } | ReportStep;

/** What "⋯" on somebody's page opens: to report it, and to block them. */
export function PlayerSheet({ open, view, whom, onView, onClose }: { open: boolean; view: PlayerView; whom: Whom; onView: (view: PlayerView) => void; onClose: () => void }) {
  const { title, body } = view.at === "menu" ? {
    title: whom.name,
    body: (
      <List>
        <Row icon={Flag} title={reportTitle("player")} onPress={() => onView({ at: "report" })} />
        <BlockRow whom={whom} onBlock={() => onView({ at: "block", whom })} onClose={onClose} />
      </List>
    ),
  } : reportShown(view, { kind: "player", id: whom.id, onView, onClose });
  return <Sheet open={open} onClose={onClose} title={title}>{body}</Sheet>;
}
