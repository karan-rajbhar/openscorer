import { useSyncExternalStore } from "react";

/**
 * `useSearchParams` for tests, as Next has it: it follows
 * `history.replaceState` (app-router.js), and so `setUrlParam`.
 */
const heard = new Set<() => void>();
const replaceState = window.history.replaceState.bind(window.history);
window.history.replaceState = (...to) => {
  replaceState(...to);
  heard.forEach((tell) => tell());
};

export function useSearchParams() {
  const search = useSyncExternalStore(
    (tell) => {
      heard.add(tell);
      return () => heard.delete(tell);
    },
    () => window.location.search,
  );
  return new URLSearchParams(search);
}
