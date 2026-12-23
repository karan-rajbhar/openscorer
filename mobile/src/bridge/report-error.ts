/** `~/lib/report-error`: the site's error log also hears from the app. */
import Constants from "expo-constants";
import { Platform } from "react-native";

export interface ClientErrorReport {
  kind: "error" | "unhandledrejection" | "boundary";
  message: string;
  stack?: string;
}

const seen = new Set<string>();

export function reportClientError(report: ClientErrorReport): void {
  if (seen.has(report.message) || seen.size > 20) return;
  seen.add(report.message);
  const version = Constants.expoConfig?.version ?? "?";
  fetch("/api/client-error", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...report, url: `app://${Platform.OS}/${version}` }),
  }).catch(() => undefined);
}

/** Whatever was thrown, as a message and a stack. */
export function describeError(value: unknown): { message: string; stack?: string } {
  return value instanceof Error
    ? { message: value.message || value.name, stack: value.stack }
    : { message: String(value) };
}
