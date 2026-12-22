"use client";

import type * as React from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "~/components/ds/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";

/**
 * The ⋯ button of a phone's top bar: everything but a screen's one main
 * action, so the header stays short. Holds the same buttons tablets show in
 * a row, each of which may open its own dialog, on top of this one. Give it
 * those buttons as children: they fill the width and a full 44px.
 */
export function ActionsSheet({
  title,
  label = "More actions",
  open,
  onOpenChange,
  onClosed,
  children,
}: {
  /** What the actions are about: the screen's name. */
  title: string;
  label?: string;
  /** To close it once an action is done; left out, it looks after itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Once it is gone and its button has the focus again. An action that
   * opens another dialog does it here: opened sooner, that dialog loses
   * the focus to the button behind it.
   */
  onClosed?: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="surface" size="icon" aria-label={label}>
          <MoreHorizontal />
        </Button>
      </DialogTrigger>
      <DialogContent
        className="sm:max-w-sm"
        // Runs just before the button is given the focus, so wait for that.
        onCloseAutoFocus={() => {
          if (onClosed) setTimeout(onClosed, 0);
        }}
      >
        <DialogHeader>
          <DialogTitle className="line-clamp-2">{title}</DialogTitle>
          <DialogDescription className="sr-only">{label}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 [&>*]:min-h-11 [&>*]:w-full">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
