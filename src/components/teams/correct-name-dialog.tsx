"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { withoutContact } from "~/lib/auction/names";
import { correctName } from "~/lib/correct-name";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { PERSON_NAME_MAX, personNameError } from "~/lib/person-name";

/**
 * The name of a squad player without an account, whole, to put right: it was
 * typed at the ground, in a hurry. Whoever has an account corrects their own.
 */
export function CorrectNameDialog({
  teamId,
  player,
  onClose,
}: {
  teamId: string;
  player: { id: string; name: string };
  onClose: () => void;
}) {
  const ids = { name: useId(), error: useId() };
  const [typed, setTyped] = useState(player.name);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const name = withoutContact(typed);
  const wrong = personNameError(name);
  const error = wrong ?? refused;
  const ready = !busy && !wrong && name !== player.name;

  const save = async () => {
    setBusy(true);
    setRefused(null);
    const { error } = await correctName(teamId, player.id, name).catch(
      () => ({ error: NETWORK_ERROR_MESSAGE }),
    );
    setBusy(false);
    if (error) {
      setRefused(error);
      return;
    }
    toast.success(`${player.name} is now ${name}`);
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Correct the name</DialogTitle>
          <DialogDescription>
            If it was misspelt. Squads and scorecards show the new one.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) void save();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor={ids.name}>Name</Label>
            <Input
              id={ids.name}
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setRefused(null);
              }}
              // An older name may be a longer one.
              maxLength={Math.max(PERSON_NAME_MAX, player.name.length)}
              autoFocus
              autoComplete="off"
              autoCapitalize="words"
              autoCorrect="off"
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? ids.error : undefined}
            />
          </div>
          {error && (
            <p id={ids.error} role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={!ready} className="w-full">
            {busy && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            Save the name
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
