import { router, type Href } from "expo-router";

/** Opens a page of the app by the website's own path ("/players/abc"). */
export const go = (path: string) => router.push(path as Href);
