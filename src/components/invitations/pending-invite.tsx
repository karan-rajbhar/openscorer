"use client";

import { useState, useTransition } from "react";
import { InviteShare } from "~/components/invite-share";
import { Button } from "~/components/ui/button";
import { cardDate } from "~/lib/dates";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/**
 * Somebody invited who has not signed in yet, in a list: to a club, or to run
 * a match's graphics. Their message once more, or the invite withdrawn.
 */
export function PendingInvite({
  invite,
  message,
  withdraw,
  onWithdrawn,
}: {
  invite: { id: string; email: string; created_at: string | null };
  message: string;
  withdraw: () => Promise<{ error?: string | null }>;
  onWithdrawn: () => void;
}) {
  const [showMessage, setShowMessage] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await withdraw();
        if (res.error) setError(res.error);
        else onWithdrawn();
      } catch {
        setError(NETWORK_ERROR_MESSAGE);
      }
    });
  };

  return (
    <li className="@container space-y-3 p-4">
      <div className="flex flex-col gap-2 @lg:flex-row @lg:items-center @lg:justify-between">
        <div className="min-w-0">
          <p className="wrap-anywhere text-sm font-semibold text-foreground">
            {invite.email}
          </p>
          <p className="text-xs text-muted-foreground">
            Invited {cardDate(invite.created_at)}, not signed in yet
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={showMessage}
            onClick={() => setShowMessage((v) => !v)}
          >
            {showMessage ? "Hide message" : "Send message again"}
          </Button>
          {confirming ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={pending}
                onClick={confirm}
              >
                {pending ? "Withdrawing…" : "Confirm withdraw"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => setConfirming(false)}
              >
                Keep invite
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setConfirming(true)}
            >
              Withdraw
            </Button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {showMessage && (
        <InviteShare id={`invite-message-${invite.id}`} text={message} />
      )}
    </li>
  );
}
