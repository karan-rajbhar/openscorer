/**
 * `window.addEventListener` and friends, for the few events the site's code
 * and its libraries wait for: "online", "offline" (scoring, Firestore, React
 * Query), "pagehide" and "visibilitychange" (the app goes to the background).
 */

type Listener = ((event: { type: string }) => void) | { handleEvent(event: { type: string }): void };

const listeners = new Map<string, Set<Listener>>();

export function addListener(type: string, listener: Listener | null): void {
  if (!listener) return;
  const set = listeners.get(type) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(type, set);
}

export function removeListener(type: string, listener: Listener | null): void {
  if (listener) listeners.get(type)?.delete(listener);
}

export function send(type: string): void {
  const event = { type };
  for (const listener of [...(listeners.get(type) ?? [])]) {
    try {
      if (typeof listener === "function") listener(event);
      else listener.handleEvent(event);
    } catch (err) {
      console.error(`A listener for "${type}" failed`, err);
    }
  }
}
