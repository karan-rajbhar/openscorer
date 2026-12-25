"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { inviteToApp } from "~/app/invitations/actions";
import { useAuth } from "~/lib/auth";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { InviteShare, inviteMessage } from "~/components/invite-share";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/**
 * Any signed-in user can invite an email to OpenScorer. No email
 * is sent: the inviter shares the generated message (e.g. on WhatsApp).
 * `main` for the button of a page that has no other, or `open`/`onOpenChange`
 * to control it from a menu item (render it outside the menu so closing the
 * menu does not unmount it). It draws its button itself: one handed down from
 * a server page may still be on its way as the page is drawn, and was missing.
 */
export function InviteDialog({
  className,
  main = false,
  open: controlledOpen,
  onOpenChange,
}: {
  className?: string;
  main?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { user } = useAuth();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const controlled = controlledOpen !== undefined;
  const open = controlled ? controlledOpen : uncontrolledOpen;
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [shareText, setShareText] = useState<string | null>(null);

  const reset = () => {
    setResult(null);
    setShareText(null);
    setPending(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    reset();
    setPending(true);
    let res: Awaited<ReturnType<typeof inviteToApp>>;
    try {
      res = await inviteToApp(email);
    } catch {
      setResult({ ok: false, text: NETWORK_ERROR_MESSAGE });
      return;
    } finally {
      setPending(false);
    }
    if ("error" in res) {
      setResult({ ok: false, text: res.error ?? "Could not save invite" });
      return;
    }
    setResult({ ok: true, text: res.message });
    if (res.shareEmail) {
      const name =
        typeof user?.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : undefined;
      setShareText(inviteMessage(name, res.shareEmail));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!controlled) setUncontrolledOpen(next);
        onOpenChange?.(next);
        if (!next) reset();
      }}
    >
      {!controlled && (
        <DialogTrigger asChild>
          <Button
            size={main ? "default" : "sm"}
            variant={main ? "default" : "outline"}
            className={className}
          >
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            Invite
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-balance">Invite someone</DialogTitle>
          <DialogDescription>
            They sign in with the Google account for this email. You send them
            the invite message yourself.
          </DialogDescription>
        </DialogHeader>
        {/* Once saved, the result takes the form's place (N18): the
            message to send is the main thing, and another invite is a
            quiet choice; the emptied, required field used to turn red. */}
        {result?.ok && shareText ? (
          <div className="space-y-4">
            <p role="status" className="text-sm text-foreground">
              Invite saved for{" "}
              <span className="font-medium">{email.trim()}</span>. Send them
              the message below.
            </p>
            <InviteShare text={shareText} />
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() => {
                reset();
                setEmail("");
              }}
            >
              Invite someone else
            </Button>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="invite-email">Google email</Label>
            <Input
              id="invite-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="name@gmail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {result && (
            <p
              role="status"
              className={
                result.ok
                  ? "text-sm text-muted-foreground"
                  : "text-sm text-destructive"
              }
            >
              {result.text}
            </p>
          )}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Saving…" : "Create invite"}
          </Button>
        </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
