import type { Cut } from "@/photo/picture";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

export type PhotoOf = { kind: "player" } | { kind: "team" | "club" | "banner"; id: string };

/** On a ground's signal a photo of 60 KB takes its time. */
const TIMEOUT_MS = 60_000;

/** Sends a photo (`src/app/api/app/photo`); what is wrong with it, or null. */
export async function sendPhoto(of: PhotoOf, cut: Cut): Promise<string | null> {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), TIMEOUT_MS);
  try {
    const whose = "id" in of ? `?id=${encodeURIComponent(of.id)}` : "";
    const res = await fetch(`/api/app/photo/${of.kind}${whose}`, {
      method: "POST",
      headers: { "Content-Type": cut.type },
      body: cut.bytes,
      signal: giveUp.signal,
    });
    if (res.status === 401) return "Sign in again to change the photo.";
    const answer = (await res.json().catch(() => null)) as { error?: string | null } | null;
    if (!res.ok || !answer) return "Could not save the photo. Try again.";
    return answer.error ?? null;
  } catch {
    return NETWORK_ERROR_MESSAGE;
  } finally {
    clearTimeout(timer);
  }
}
