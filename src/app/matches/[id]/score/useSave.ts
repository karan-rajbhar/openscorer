import { useIsMutating, useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";

const KEY = "scoring-save";

/**
 * A save from a sheet, known by `what` it saves: the scorer goes on scoring
 * and may close the sheet before the answer. Opened again meanwhile, it
 * shows what is on its way (`saving`) and does not send it twice; and a late
 * answer closes the sheet it was sent from, never the one open by then.
 */
export function useSave(what: string, onSaved: () => void) {
  const queryClient = useQueryClient();
  const mutationKey = [KEY, what];
  const saving = useIsMutating({ mutationKey }) > 0;
  const { mutate } = useMutation({
    mutationKey,
    // Without a signal it is kept on the phone; React Query would hold it back.
    networkMode: "always",
    mutationFn: (work: () => Promise<boolean>) => work(),
  });
  /** `work` says itself how it went (nobody may be here to), and whether it is done. */
  const save = (work: () => Promise<boolean>, then: () => void = onSaved) => {
    // Not told from `saving`: a second tap can come before the first is drawn.
    if (queryClient.isMutating({ mutationKey }) > 0) return;
    // React Query leaves this out once the sheet is gone.
    mutate(work, { onSuccess: (done) => done && then() });
  };
  return { saving, save };
}

/** All that is on its way from a sheet, open or closed, by what it saves. */
export const useSavesOnWay = () =>
  useMutationState({ filters: { mutationKey: [KEY], status: "pending" }, select: (m) => String(m.options.mutationKey?.[1]) });
