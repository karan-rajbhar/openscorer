import { FileText, Image as ImageIcon } from "lucide-react-native";
import { useState } from "react";
import { auctionFiles } from "@/files/app-files";
import { FileList } from "@/files/file-list";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { SquadsPicture } from "./squads-picture";
import type { LiveAuction } from "./use-live-auction";

/** Once it is over, for whoever may see the auction: its squads as a picture, its report, and its lists for a spreadsheet. */
export function ResultFiles({ now }: { now: LiveAuction }) {
  const [open, setOpen] = useState<"picture" | "files" | null>(null);
  const files = auctionFiles(now);
  if (files.length === 0) return null;
  const close = () => setOpen(null);
  return (
    <>
      <List>
        <Row testID="squads-picture" icon={ImageIcon} title="Squads as a picture" note="For your group" onPress={() => setOpen("picture")} />
        <Row testID="result-files" icon={FileText} title="The result as a file" note="PDF, or lists for a spreadsheet" onPress={() => setOpen("files")} />
      </List>
      <Sheet open={open === "picture"} onClose={close} title="Squads as a picture" note={now.auction.name}>
        <SquadsPicture now={now} onClose={close} />
      </Sheet>
      <Sheet open={open === "files"} onClose={close} title="The result as a file" note={now.auction.name}>
        {files.map((file) => <FileList key={file.called} file={file} onDone={close} />)}
      </Sheet>
    </>
  );
}
