import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { DELETE_ACCOUNT } from "~/lib/delete-account-words";
import { TABLE_COLUMNS } from "~/lib/firebase/schema";
import { ACT_WORDS } from "~/lib/reports/words";
import { PRIVACY } from "./privacy";
import { TERMS } from "./terms";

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

it("no cookie but those it names: two for the sign-in, one for who blocked somebody", () => {
  const sets = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((file) => /(?<!\.test)\.tsx?$/.test(file) && /document\.cookie = |cookies\.set\(/.test(read(`src/${file}`)));
  expect(["app/api/auth/session/route.ts", "lib/blocks/on-device.ts"]).toEqual(expect.arrayContaining(sets));
});

it("a picture that was taken off because of a report is kept 180 days, wherever that is said", () => {
  expect(read("src/lib/reports/store.ts")).toContain("KEPT_MS = 180 * 24 * 60 * 60 * 1000;");
  const section = (title: string) => JSON.stringify(PRIVACY.sections.find((s) => s.title === title));
  for (const words of [
    section("Where is it kept, and for how long?"),
    section("What happens when you delete your account?"),
    JSON.stringify(DELETE_ACCOUNT.stays),
  ]) {
    expect(words).toMatch(/because of a report[^"]*(","[^"]*)?180 days/);
  }
  expect(ACT_WORDS.picture.does).toContain("180 days");
});

it("the terms say what goes off before anybody has looked, and what the rules in short say", () => {
  const said = JSON.stringify(TERMS.sections.find((s) => s.title === "What happens when something is reported?"));
  expect(said).toMatch(/naked or sexual is hidden at once, until we have looked/);
  expect(said).toContain("What is a crime we report to the police.");
});

it("nothing is kept of a person that it does not name", () => {
  const named = [
    "id", "full_name", "avatar_url", "avatar_source", "location", "playing_role", "batting_hand", "bowling_style", "username",
    "is_active", "is_placeholder", "is_former", "name_lower", "search_prefixes", "created_at", "updated_at",
    // The team that added somebody without an account: nobody's who has one.
    "home_ids",
    "email", "phone", "terms_version", "terms_accepted_at",
  ];
  expect(named).toEqual(expect.arrayContaining([...TABLE_COLUMNS.users, ...TABLE_COLUMNS.users_private]));
});
