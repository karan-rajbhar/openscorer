import { router, type Href } from "expo-router";
import { tappedTwice } from "./pull-down";

/** Opens a page of the app by the website's own path ("/players/abc"); once, for a double tap. */
export const go = (path: string) => {
  if (!tappedTwice(path)) router.push(path as Href);
};
