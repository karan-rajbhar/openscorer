/**
 * Whether the page is out of sight (another tab, a locked phone), and when
 * that changes. The phone apps have their own version of this file, for an
 * app sent to the background: see `mobile/metro.config.js`.
 */

export function isPageHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/** Calls `listener` at every change; returns how to stop. */
export function onPageVisibility(listener: () => void): () => void {
  if (typeof document === "undefined") return () => undefined;
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}
