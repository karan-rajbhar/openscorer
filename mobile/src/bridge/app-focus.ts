import { focusManager } from "@tanstack/react-query";

type Listen = (tell: (state: string) => void) => { remove: () => void };

/**
 * The pages are read again when the app comes back, not also when it goes.
 * Left to itself React Query takes every "visibilitychange" for a return:
 * there is no `document` here that says which of the two it was.
 */
export const followApp = (listen: Listen): void =>
  focusManager.setEventListener((setFocused) => {
    // "inactive" (a call, the app switcher) is still on screen.
    const heard = listen((state) => setFocused(state !== "background"));
    return () => heard.remove();
  });
