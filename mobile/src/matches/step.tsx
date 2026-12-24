import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/bridge/toast";
import { Button } from "@/ui/button";
import { whyNotDone } from "~/lib/network-error";
import { closeMatchSheet, leaveMatchSheet, useMatchSheet } from "./match-sheet-store";

/** What the steps behind "⋯" have in common (`more-sheet.tsx`, `no-show.tsx`). */

/** Back to "⋯", or away. Not while something is being sent. */
export function Back({ label = "Back" }: { label?: string }) {
  const busy = useMatchSheet((s) => s.busy);
  return <Button wide look="ghost" label={label} disabled={busy} onPress={leaveMatchSheet} />;
}

/** Sends one change with the sheet open. Once it is made, every list and page is asked again. */
export function useSend() {
  const queries = useQueryClient();
  const busy = useMatchSheet((s) => s.busy);
  const send = async (work: () => Promise<{ error: string | null }>, done: string, then: () => void = () => void queries.invalidateQueries()) => {
    if (useMatchSheet.getState().busy) return;
    useMatchSheet.setState({ busy: true });
    const { error } = await work().catch((e) => ({ error: whyNotDone(e) }));
    useMatchSheet.setState({ busy: false });
    if (error) {
      toast.error(error);
      return;
    }
    closeMatchSheet();
    toast.success(done);
    then();
  };
  return { busy, send };
}
