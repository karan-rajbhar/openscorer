/** Ends the account's sessions on every device, this one too. */
export async function signOutEverywhere(): Promise<void> {
  const res = await fetch("/api/app/session", { method: "DELETE" });
  if (!res.ok) throw new Error("Could not sign out on all devices. Try again.");
}
