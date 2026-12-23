import { router, useIsFocused, type Href } from "expo-router";
import { useEffect } from "react";
import { tappedTwice } from "./pull-down";

/** Opens a page of the app by the website's own path ("/players/abc"); once, for a double tap. */
export const go = (path: string) => {
  if (!tappedTwice(path)) router.push(path as Href);
};

/** Back from a form once it is saved; not while another page lies over it, as that would be the one to go. */
export function useBackOnce(saved: boolean): void {
  const inFront = useIsFocused();
  useEffect(() => {
    if (saved && inFront) router.back();
  }, [saved, inFront]);
}
