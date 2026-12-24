import type { SponsorSlot } from "~/lib/firebase/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

export type PhotoOf =
  | { kind: "player" }
  | { kind: "team" | "club" | "banner"; id: string }
  /** A new one, at the end of theirs: one for each `request`, however often it is sent. */
  | { kind: "sponsor"; id: string; scope: "club" | "tournament"; name: string; slots: SponsorSlot[]; request: string };

/** On a ground's signal a photo of 60 KB takes its time. */
const TIMEOUT_MS = 60_000;

const whose = (of: PhotoOf): string => {
  if (of.kind === "player") return "";
  const id = `?id=${encodeURIComponent(of.id)}`;
  return of.kind === "sponsor" ? `${id}&scope=${of.scope}&name=${encodeURIComponent(of.name)}${of.slots.map((slot) => `&slots=${slot}`).join("")}&request_id=${of.request}` : id;
};

/** Sends a photo (`src/app/api/app/photo`); what is wrong with it, or null. `cut`: a `Cut`, said without phone code, as the site tests this. */
export async function sendPhoto(of: PhotoOf, cut: { type: string; bytes: Uint8Array<ArrayBuffer> }): Promise<string | null> {
  const it = of.kind === "sponsor" ? "logo" : "photo";
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`/api/app/photo/${of.kind}${whose(of)}`, {
      method: "POST",
      headers: { "Content-Type": cut.type },
      body: cut.bytes,
      signal: giveUp.signal,
    });
    if (res.status === 401) return `Sign in again to change the ${it}.`;
    const answer = (await res.json().catch(() => null)) as { error?: string | null } | null;
    if (!res.ok || !answer) return `Could not save the ${it}. Try again.`;
    return answer.error ?? null;
  } catch {
    return NETWORK_ERROR_MESSAGE;
  } finally {
    clearTimeout(timer);
  }
}
