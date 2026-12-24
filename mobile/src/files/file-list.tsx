import { Download, Share2 } from "lucide-react-native";
import { useEffect, useRef, type ReactNode } from "react";
import { AccessibilityInfo, ActivityIndicator, View } from "react-native";
import { useUnderWay } from "@/data/under-way";
import { List, Row } from "@/ui/list";
import { useSheetUp } from "@/ui/sheet";
import { useColors } from "@/ui/theme";
import { rowsOf, type AppFile } from "./app-files";
import { savesTo } from "./downloads";
import { doing, sendFile } from "./send-file";

const ICON = { share: Share2, save: Download };

interface FileListProps {
  file: AppFile | null;
  /** Puts the sheet it is in away, once the file is out. */
  onDone: () => void;
  /** Something else of this sheet is being shared. */
  busy?: boolean;
  /** Why it cannot be had yet. */
  waits?: string;
  /** More rows, below the file's. */
  children?: ReactNode;
}

/** A file to share or to download. In a sheet, which can be closed while the file is on its way. */
export function FileList({ file, onDone, busy = false, waits, children }: FileListProps) {
  const colors = useColors();
  const underWay = useUnderWay((all) => all.files);
  // One share sheet at a time: a file that comes meanwhile is offered in a message.
  const free = useSheetUp() && !busy;
  const there = useRef(false);
  useEffect(() => {
    there.current = free;
    return () => { there.current = false; };
  }, [free]);
  return (
    <List>
      {file && rowsOf(file, savesTo).map(({ how, title, note }) => {
        const now = underWay === doing(file, how);
        return (
          <Row
            key={how} testID={`${how}-${file.called.replace("the ", "").replaceAll(" ", "-")}`} icon={ICON[how]} title={title} note={waits ?? note}
            // In the icon's place: no text of the row breaks anew, and nothing moves.
            lead={now ? <ActivityIndicator color={colors.brand} style={{ width: 21 }} /> : undefined} end={<View />}
            disabled={busy || waits !== undefined || (underWay !== undefined && !now)}
            onPress={() => {
              AccessibilityInfo.announceForAccessibility("Getting it ready");
              void sendFile(file, how, { there: () => there.current, done: onDone });
            }}
          />
        );
      })}
      {children}
    </List>
  );
}
