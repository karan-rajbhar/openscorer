import { useNavigation, usePreventRemove } from "expo-router";
import { useState } from "react";
import { Button } from "@/ui/button";
import { Sheet } from "@/ui/sheet";

/** Asks before a page is left with something typed on it. */
export function LeaveGuard({ changed }: { changed: boolean }) {
  const navigation = useNavigation();
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  usePreventRemove(changed, ({ data }) => setLeaving(() => () => navigation.dispatch(data.action)));
  return (
    <Sheet open={leaving !== null} onClose={() => setLeaving(null)} title="Leave without saving?" note="What you typed here will be lost.">
      <Button wide label="Keep editing" onPress={() => setLeaving(null)} />
      <Button wide look="danger" label="Leave" onPress={() => { const leave = leaving; setLeaving(null); leave?.(); }} />
    </Sheet>
  );
}
