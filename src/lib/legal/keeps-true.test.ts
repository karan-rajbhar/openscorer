import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * What would make a sentence of the privacy policy (`privacy.ts`) untrue. One
 * of these fails: change the policy first, and Google's data form with it.
 */

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const settings = read("apphosting.yaml").split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");

it("notifications are made by the phone itself, and nobody checks browsers for us", () => {
  expect(settings).not.toMatch(/VAPID|APPCHECK|RECAPTCHA/i);
  expect(read("mobile/app.json")).toContain('"enableRemoteNotifications": false');
});

it("no ads, nobody who counts visits, no error service of others", () => {
  for (const file of ["package.json", "mobile/package.json"]) {
    const { dependencies, devDependencies } = JSON.parse(read(file)) as Record<string, Record<string, string>>;
    const names = Object.keys({ ...dependencies, ...devDependencies }).join(" ");
    expect(names).not.toMatch(/analytics|admob|\bads?\b|sentry|bugsnag|crashlytics|datadog|posthog|mixpanel|amplitude|segment|appsflyer|adjust|onesignal|facebook|fbsdk/i);
  }
});

it("the app asks for the camera alone, and never for a place, contacts or the microphone", () => {
  const { expo } = JSON.parse(read("mobile/app.json")) as { expo: { android: { permissions?: string[]; blockedPermissions?: string[] }; plugins: unknown[] } };
  expect(expo.android.permissions ?? []).not.toEqual(expect.arrayContaining([expect.stringMatching(/LOCATION|CONTACTS|RECORD_AUDIO|CALENDAR/)]));
  expect(JSON.stringify(expo.plugins)).toContain('"microphonePermission":false');
  expect(Object.keys((JSON.parse(read("mobile/package.json")) as { dependencies: object }).dependencies).join(" ")).not.toMatch(/location|contacts|expo-av|expo-audio|expo-calendar|tracking-transparency/);
});

it("scores are kept in Singapore, pictures in the United States", () => {
  const where = read("AGENTS.md");
  expect(where).toMatch(/asia-southeast1/);
  expect(where).toMatch(/us-east1/);
});
