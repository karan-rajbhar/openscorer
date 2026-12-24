import { useIsFocused, usePreventRemove } from "expo-router";
import { useState } from "react";
import { Button } from "./button";
import { Sheet } from "./sheet";

/** Asks before a page is left with something changed on it. */
export function LeaveGuard({ changed }: { changed: boolean }) {
  const inFront = useIsFocused();
  /** `go`: on to where one was going. The action it holds, sent again by ourselves, would be held back again. */
  const [leave, setLeave] = useState<null | { go: () => void; covered: boolean }>(null);
  const [left, setLeft] = useState(false);
  usePreventRemove(changed && !left, ({ repeat }) => setLeave({ go: repeat, covered: !inFront }));
  return (
    <Sheet overAll={leave?.covered} open={leave !== null} onClose={() => setLeave(null)} title="Leave without saving?" note="What you changed here will be lost.">
      <Button wide label="Keep editing" onPress={() => setLeave(null)} />
      <Button wide look="danger" label="Leave" onPress={() => { setLeft(true); setLeave(null); leave?.go(); }} />
    </Sheet>
  );
}
