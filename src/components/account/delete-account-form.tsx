"use client";

import { useId, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { deleteOwnAccount } from "~/app/account/actions";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { ListCard, ListRow, SectionHeader } from "~/components/ds/list";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { useAuth } from "~/lib/auth";
import {
  ALONE_SHOWN,
  aloneRows,
  DELETE_ACCOUNT,
  DELETE_WORD,
  unsentBefore,
} from "~/lib/delete-account-words";
import type { RunAlone } from "~/lib/firebase/rpc/delete-account";
import { confirmsMatchDelete } from "~/lib/match-delete";
import { whyNotDone } from "~/lib/network-error";
import { getTotalPendingCount } from "~/lib/offline-queue";

const noop = () => () => {};

/** What they may want to do before, then the word and the button. Nothing of the first holds them up. */
export function DeleteAccountForm({
  email,
  alone,
}: {
  email: string | null;
  /** Null when it could not be read. */
  alone: RunAlone[] | null;
}) {
  const { signOut } = useAuth();
  const inputId = useId();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [pending, startTransition] = useTransition();
  const unsent = unsentBefore(
    useSyncExternalStore(noop, getTotalPendingCount, () => 0),
  );
  const confirmed = confirmsMatchDelete(typed, DELETE_WORD);
  const rows = aloneRows(alone ?? []);
  const shown = all ? rows : rows.slice(0, ALONE_SHOWN);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmed || pending) return;
    setError(null);
    startTransition(async () => {
      const res = await deleteOwnAccount(typed).catch((err: unknown) => ({
        success: false,
        error: whyNotDone(err),
      }));
      if (!res.success) {
        setError(res.error);
        return;
      }
      toast.success(DELETE_ACCOUNT.done);
      await signOut().catch(() => window.location.reload());
    });
  };

  return (
    <>
      {alone === null && (
        <p className="text-sm text-muted-foreground">{DELETE_ACCOUNT.notRead}</p>
      )}
      {rows.length > 0 && (
        <section aria-labelledby={`${inputId}-alone`} className="space-y-3">
          <SectionHeader
            id={`${inputId}-alone`}
            title={DELETE_ACCOUNT.alone}
            description={DELETE_ACCOUNT.handOn}
          />
          <ListCard>
            {shown.map(({ path, title, note }) => (
              <ListRow key={path} href={path} title={title} subtitle={note} />
            ))}
          </ListCard>
          {shown.length < rows.length && (
            <Button
              variant="soft"
              className="w-full"
              onClick={() => setAll(true)}
            >
              Show all {rows.length}
            </Button>
          )}
        </section>
      )}
      <Card>
        <form onSubmit={handleSubmit} className="space-y-4 p-4 sm:p-5">
          {email && (
            <p className="wrap-anywhere text-sm text-muted-foreground">
              Signed in as{" "}
              <span className="font-medium text-foreground">{email}</span>
            </p>
          )}
          {unsent && <p className="text-sm text-destructive">{unsent}</p>}
          <div className="space-y-1.5">
            <Label htmlFor={inputId} className="text-sm font-medium">
              {DELETE_ACCOUNT.typeIt}
            </Label>
            <Input
              id={inputId}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              disabled={pending}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${inputId}-error` : undefined}
            />
            {error && (
              <p
                id={`${inputId}-error`}
                role="alert"
                className="text-sm text-destructive"
              >
                {error}
              </p>
            )}
          </div>
          <Button
            type="submit"
            variant="destructive"
            className="w-full sm:w-auto"
            disabled={!confirmed || pending}
          >
            {pending ? "Deleting..." : DELETE_ACCOUNT.button}
          </Button>
        </form>
      </Card>
    </>
  );
}
