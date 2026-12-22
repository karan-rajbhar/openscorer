"use client";

import * as React from "react";
import { cardSurface } from "~/components/ds/card";
import { reportClientError } from "~/lib/report-error";
import { cn } from "~/lib/utils";

interface CardBoundaryProps {
  /** Changes when what the card shows does, so it is tried again. */
  resetKey?: unknown;
  /** Inside another card: no surface of its own. */
  bare?: boolean;
  children: React.ReactNode;
}

/**
 * Around one card of a list: when it cannot be shown (a stored value that
 * is not what it should be), it says so in its place and the rest of the
 * list stays. Without it the error reaches `app/error.tsx`, which replaces
 * the whole page for everybody.
 */
export class CardBoundary extends React.Component<
  CardBoundaryProps,
  { failed: boolean; resetKey: unknown }
> {
  state = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(
    props: CardBoundaryProps,
    state: { resetKey: unknown },
  ) {
    return props.resetKey === state.resetKey
      ? null
      : { failed: false, resetKey: props.resetKey };
  }

  componentDidCatch(error: Error) {
    reportClientError({
      kind: "boundary",
      message: error.message || "A card could not be shown",
      stack: error.stack,
    });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p
        className={cn(
          !this.props.bare && cardSurface,
          "flex h-full items-center justify-center p-4 text-center text-sm text-muted-foreground",
        )}
      >
        This match could not be shown
      </p>
    );
  }
}
