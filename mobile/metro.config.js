const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

/**
 * The app runs the website's own code (`../src`, imported as `~/...`): the
 * scoring engine, the queue of balls not sent yet, the live listeners, the
 * rules. Only what a browser has and a phone has not is swapped here, one
 * file for another; everything else is the same file the site runs.
 */

const APP = __dirname;
const SITE = path.resolve(APP, "../src");
const here = (file) => path.join(APP, "src", file);

/** Packages of the site that the app has another version of (or no need of). */
const PACKAGES = {
  "client-only": here("bridge/empty.ts"),
  "server-only": here("bridge/empty.ts"),
  "next/navigation": here("bridge/next-navigation.ts"),
  sonner: here("bridge/toast.ts"),
  clsx: here("bridge/class-names.ts"),
  "tailwind-merge": here("bridge/class-names.ts"),
};

/** The site's files that the app has its own version of. */
const FILES = {
  "env.js": here("bridge/env.ts"),
  "lib/auth.tsx": here("bridge/auth.tsx"),
  "lib/device-store.ts": here("bridge/device-store.ts"),
  "lib/haptics.ts": here("bridge/haptics.ts"),
  "lib/hooks/useWakeLock.ts": here("bridge/use-wake-lock.ts"),
  "lib/page-visibility.ts": here("bridge/page-visibility.ts"),
  "lib/pwa/service-worker.ts": here("bridge/service-worker.ts"),
  "lib/report-error.ts": here("bridge/report-error.ts"),
  "lib/speech.ts": here("bridge/speech.ts"),
  "lib/url-state.ts": here("bridge/url-state.ts"),
  "components/matches/use-match-share.ts": here("bridge/use-match-share.ts"),
  "app/matches/[id]/score/screen/dialogs.ts": here("bridge/dialogs.ts"),
  // Server actions: called over the network (`bridge/call-action.ts`).
  "app/account/actions.ts": here("bridge/actions/account.js"),
  "app/blocked/actions.ts": here("bridge/actions/blocked.js"),
  "app/clubs/actions.ts": here("bridge/actions/clubs.js"),
  "app/clubs/club-teams.ts": here("bridge/actions/clubs.js"),
  "app/dashboard/actions.ts": here("bridge/actions/dashboard.js"),
  "app/follows/actions.ts": here("bridge/actions/follows.js"),
  "app/invitations/actions.ts": here("bridge/actions/invitations.js"),
  "app/matches/club.ts": here("bridge/actions/matches.js"),
  "app/matches/mutations.ts": here("bridge/actions/matches.js"),
  "app/matches/queries.ts": here("bridge/actions/matches.js"),
  "app/matches/reschedule.ts": here("bridge/actions/matches.js"),
  "app/matches/streamers.ts": here("bridge/actions/matches.js"),
  "app/overlay/channel/actions.ts": here("bridge/actions/overlay.js"),
  "app/overlay/sponsor-actions.ts": here("bridge/actions/overlay.js"),
  "app/players/actions.ts": here("bridge/actions/players.js"),
  "app/players/claims.ts": here("bridge/actions/players.js"),
  "app/reports/actions.ts": here("bridge/actions/reports.js"),
  "app/search/actions.ts": here("bridge/actions/search.js"),
  "app/teams/actions.ts": here("bridge/actions/teams.js"),
  "app/terms/actions.ts": here("bridge/actions/terms.js"),
  "app/tournaments/actions.ts": here("bridge/actions/tournaments.js"),
  "app/tournaments/auction-actions.ts": here("bridge/actions/tournaments.js"),
  "app/tournaments/bracket-actions.ts": here("bridge/actions/tournaments.js"),
  "app/tournaments/scorers.ts": here("bridge/actions/tournaments.js"),
};

const config = getDefaultConfig(APP);
config.watchFolders = [...(config.watchFolders ?? []), SITE];

const inSite = (file) => file.startsWith(SITE + path.sep);

config.resolver.resolveRequest = (context, name, platform) => {
  if (Object.hasOwn(PACKAGES, name)) {
    return { type: "sourceFile", filePath: PACKAGES[name] };
  }
  const fromSite = inSite(context.originModulePath);
  const isPath = name.startsWith(".") || path.isAbsolute(name);
  const target = name.startsWith("~/")
    ? path.join(SITE, name.slice(2))
    : name.startsWith("@/")
      ? here(name.slice(2))
      : name;
  // A package the site's code asks for is the app's copy of it: one React,
  // one Firebase.
  const origin =
    fromSite && !isPath && target === name
      ? { ...context, originModulePath: here("bridge/empty.ts") }
      : context;
  const found = context.resolveRequest(origin, target, platform);
  if (found.type === "sourceFile" && inSite(found.filePath)) {
    const file = path.relative(SITE, found.filePath).split(path.sep).join("/");
    if (Object.hasOwn(FILES, file)) {
      return { type: "sourceFile", filePath: FILES[file] };
    }
  }
  return found;
};

module.exports = config;
