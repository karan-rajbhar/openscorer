import { FileText } from "lucide-react-native";
import { useState } from "react";
import { auctionFiles } from "@/files/app-files";
import { FileList } from "@/files/file-list";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import type { LiveAuction } from "./use-live-auction";

/** Once it is over, for whoever may see the auction: its report, and its lists for a spreadsheet. */
export function ResultFiles({ now }: { now: LiveAuction }) {
  const [open, setOpen] = useState(false);
  const files = auctionFiles(now);
  if (files.length === 0) return null;
  const close = () => setOpen(false);
  return (
    <>
      <List><Row testID="result-files" icon={FileText} title="The result as a file" note="PDF, or lists for a spreadsheet" onPress={() => setOpen(true)} /></List>
      <Sheet open={open} onClose={close} title="The result as a file" note={now.auction.name}>
        {files.map((file) => <FileList key={file.called} file={file} onDone={close} />)}
      </Sheet>
    </>
  );
}
