"use client";

import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { cn } from "~/lib/utils";

export { clubInviteMessage, inviteLink, inviteMessage } from "~/lib/invite-message";

/** Read-only invite message with Share on WhatsApp and Copy actions. */
export function InviteShare({
  text,
  id = "invite-message",
  label = "Invite message",
  hint,
  link,
  className,
}: {
  text: string;
  /** Textarea id; pass a unique one when several are on the page. */
  id?: string;
  /** What the message is called, over it. */
  label?: string;
  /** A line under the message. */
  hint?: string;
  /** Copy puts only this link on the clipboard (the message holds it). */
  link?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const hintId = `${id}-hint`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(link ?? text);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
    }
  };

  return (
    <div className={cn("space-y-3 border-t border-border pt-4", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        readOnly
        rows={4}
        value={text}
        aria-describedby={hint ? hintId : undefined}
        onFocus={(e) => e.currentTarget.select()}
        className="resize-none"
      />
      {hint && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button asChild className="flex-1 gap-1.5">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle className="h-4 w-4 shrink-0" />
            Share on WhatsApp
          </a>
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={handleCopy}
          className="flex-1 gap-1.5"
        >
          {copied ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <Copy className="h-4 w-4 shrink-0" />
          )}
          {link
            ? copied
              ? "Link copied"
              : "Copy link"
            : copied
              ? "Copied"
              : "Copy"}
        </Button>
      </div>
      {copyFailed && (
        <p role="status" className="text-sm text-destructive">
          {link
            ? "Copy failed. Select the link in the message instead."
            : "Copy failed. Select the text instead."}
        </p>
      )}
    </div>
  );
}
