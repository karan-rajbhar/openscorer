import { useSyncExternalStore } from "react";

const watch = (changed: () => void) => {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
};

/** Whether the phone has a connection at all. */
export const useOnline = (): boolean => useSyncExternalStore(watch, () => navigator.onLine);
