"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ds/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { useAuth } from "~/lib/auth";
import { useBlocked, useSetBlocked } from "~/lib/blocks/use-blocks";
import {
  BLOCK_DOES,
  blockTitle,
  blockedNow,
  unblockedNow,
  type Whom,
} from "~/lib/blocks/words";
import { useSignInHref } from "~/lib/sign-in";

/** Blocks or unblocks, and has the page drawn again: the server's lists go by it too. */
export function useBlocking(whom: Whom) {
  const router = useRouter();
  const setBlocked = useSetBlocked();
  const [busy, setBusy] = useState(false);
  /** Answers with what went wrong, or null. */
  const set = async (blocked: boolean): Promise<string | null> => {
    setBusy(true);
    const problem = await setBlocked(whom.id, blocked);
    setBusy(false);
    if (problem) return problem;
    toast.success(blocked ? blockedNow(whom) : unblockedNow(whom));
    router.refresh();
    return null;
  };
  return { busy, set };
}

/** What blocking does, and the button. Inside a dialog: its own, or that of a report. */
export function BlockQuestion({
  whom,
  onClose,
}: {
  whom: Whom;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const signIn = useSignInHref();
  const { busy, set } = useBlocking(whom);
  const [error, setError] = useState<string | null>(null);
  const block = async () => {
    const problem = await set(true);
    setError(problem);
    if (!problem) onClose();
  };
  return (
    <>
      <DialogHeader className="wrap-anywhere">
        <DialogTitle>{blockTitle(whom)}</DialogTitle>
        <DialogDescription asChild>
          <ul className="space-y-2 pt-1 text-left">
            {BLOCK_DOES.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </DialogDescription>
      </DialogHeader>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        {user ? (
          <Button
            variant="destructive"
            loading={busy}
            onClick={() => void block()}
          >
            Block
          </Button>
        ) : (
          <Button asChild>
            <Link href={signIn}>Sign in to block</Link>
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

/** Block or Unblock, in the ⋯ of a player's page. */
export function BlockButton({ whom }: { whom: Whom }) {
  const blocked = useBlocked().has(whom.id);
  const { busy, set } = useBlocking(whom);
  const [open, setOpen] = useState(false);
  const unblock = async () => {
    const problem = await set(false);
    if (problem) toast.error(problem);
  };
  return (
    <>
      <Button
        variant="outline"
        className="h-auto whitespace-normal py-2 wrap-anywhere"
        loading={busy}
        onClick={() => (blocked ? void unblock() : setOpen(true))}
      >
        {!busy && <Ban aria-hidden="true" />}
        {blocked ? "Unblock" : "Block"} {whom.name || "this player"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <BlockQuestion whom={whom} onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
