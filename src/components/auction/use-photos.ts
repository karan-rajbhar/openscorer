"use client";

import { useEffect, useReducer } from "react";
import { preload } from "react-dom";

/**
 * Player photos an auction shows large. Storage takes one to four seconds
 * to begin sending one, so a photo asked for when its player comes up
 * leaves an empty box on the big screen: photos are fetched ahead, and
 * until one is here the initials stand in for it. Each is kept by the
 * browser for a year (`IMMUTABLE_CACHE_CONTROL`), so it is fetched once.
 */

/** Photos this page has loaded, and those on their way. */
const loaded = new Set<string>();
const coming = new Map<string, Promise<void>>();

/** How many are fetched at a time: the screen's own reads go on beside them. */
const AT_ONCE = 3;

function load(url: string): Promise<void> {
  if (loaded.has(url)) return Promise.resolve();
  const already = coming.get(url);
  if (already) return already;
  const photo = new Promise<void>((resolve) => {
    const img = new Image();
    // One that fails keeps its initials; a later look tries again.
    const done = (ok: boolean) => {
      if (ok) loaded.add(url);
      coming.delete(url);
      resolve();
    };
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = url;
  });
  coming.set(url, photo);
  return photo;
}

/** `url` once the browser has the photo; null until then. */
export function useLoadedPhoto(url: string | null | undefined): string | null {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const here = !!url && loaded.has(url);
  if (url) preload(url, { as: "image" });
  useEffect(() => {
    if (!url || here) return;
    let gone = false;
    void load(url).then(() => {
      if (!gone) redraw();
    });
    return () => {
      gone = true;
    };
  }, [url, here]);
  return here ? url : null;
}

/** Fetches `urls` a few at a time, in order, before they are needed. */
export function usePhotosAhead(urls: readonly string[]): void {
  // The same photos in a new array (a bid came in) start nothing again.
  const key = urls.join("\n");
  useEffect(() => {
    const queue = key ? key.split("\n") : [];
    let stopped = false;
    const work = async () => {
      for (let url = queue.shift(); url && !stopped; url = queue.shift()) {
        await load(url);
      }
    };
    for (let i = 0; i < AT_ONCE; i++) void work();
    return () => {
      stopped = true;
    };
  }, [key]);
}
