import * as React from "react";

/**
 * What the React Compiler adds to the app's files (`vitest.config.ts`) asks
 * the component being drawn for its memory. A test may call one of the app's
 * hooks by itself, to see what it would read: there each call is the first.
 */
const FIRST = Symbol.for("react.memo_cache_sentinel");

interface Drawing {
  H: { useMemoCache: (size: number) => unknown[] } | null;
}
const drawing = (
  React as unknown as Record<
    "__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE",
    Drawing
  >
).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

export const c = (size: number): unknown[] =>
  drawing.H?.useMemoCache(size) ?? new Array<unknown>(size).fill(FIRST);
