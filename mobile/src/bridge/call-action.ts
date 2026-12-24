/**
 * The site's server actions, from the app: `POST /api/app/{area}/{name}`
 * (`../../../src/app/api/app`). Same names, arguments and answers. A request
 * that gets no answer rejects, as a server action does in the browser.
 */

import { toWire } from "~/lib/app-api/wire";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/** An action nobody has answered by now is not going to be. */
const TIMEOUT_MS = 30_000;

type Action = (...args: unknown[]) => Promise<unknown>;

export function callAction(area: string, name: string): Action {
  return async (...args) => {
    const giveUp = new AbortController();
    const timer = setTimeout(() => giveUp.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`/api/app/${area}/${name}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ args: toWire(args) }),
        signal: giveUp.signal,
      });
      const answer = (await res.json().catch(() => null)) as
        | { result?: unknown; redirect?: string; error?: string }
        | null;
      if (!res.ok) {
        throw new Error(`${area}/${name}: ${answer?.error ?? `HTTP ${res.status}`}`);
      }
      // It answered, and the line went before all of it was here.
      if (!answer) throw new Error(NETWORK_ERROR_MESSAGE);
      // Where the site would go next ("/teams/abc"), for what was made.
      return answer.redirect ? { redirect: answer.redirect } : answer.result;
    } finally {
      clearTimeout(timer);
    }
  };
}

/** Every action of an area, by name, each made once. */
export function actionsOf(area: string): Record<string, Action> {
  const made = new Map<string, Action>();
  return new Proxy({} as Record<string, Action>, {
    get(_, name) {
      if (name === "__esModule") return true;
      if (typeof name !== "string") return undefined;
      let action = made.get(name);
      if (!action) made.set(name, (action = callAction(area, name)));
      return action;
    },
  });
}
