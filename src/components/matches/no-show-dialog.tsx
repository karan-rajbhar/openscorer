"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "~/components/ds/button";
import { ChoiceGroup } from "~/components/ds/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { abandonMatch } from "~/app/matches/mutations";
import type { Match } from "~/lib/match-types";
import { whyNotDone } from "~/lib/network-error";
import {
  FOR_GOOD,
  missingChoices,
  NO_SHOW,
  noShowOf,
  type Missing,
} from "~/lib/no-show";

/**
 * A side did not turn up. Nothing opens the match again: first who is
 * missing, then a button that names the winner. In the app it is
 * `mobile/src/matches/no-show.tsx`.
 */
export function NoShowDialog({
  match,
  onClose,
}: {
  match: Match;
  onClose: () => void;
}) {
  const router = useRouter();
  const [missing, setMissing] = useState<Missing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const its = missing && noShowOf(match, missing);

  const end = () => {
    if (!its) return;
    setError(null);
    startTransition(async () => {
      const res = await abandonMatch(match.id, its.params).catch((e) => ({
        error: whyNotDone(e),
      }));
      if (res.error) {
        setError(res.error);
        return;
      }
      toast.success(its.done);
      onClose();
      router.refresh();
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-panel shadow-float sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{NO_SHOW}</DialogTitle>
          <DialogDescription>
            The match ends without a ball bowled.
          </DialogDescription>
        </DialogHeader>
        <ChoiceGroup
          legend="Which side is missing?"
          name="missing-side"
          value={missing}
          onChange={setMissing}
          options={missingChoices(match).map(([value, label]) => ({
            value,
            label,
          }))}
        />
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {its && [its.result, its.means, FOR_GOOD].filter(Boolean).join(" ")}
        </p>
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            onClick={end}
            loading={pending}
            disabled={!its}
            // It holds a side's whole name.
            className="h-auto min-h-11 whitespace-normal py-2 wrap-anywhere"
          >
            {its?.yes ?? "Choose a side"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
