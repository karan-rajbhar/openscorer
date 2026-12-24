import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Every merge puts an app there: `.github/workflows/android-apk.yml`. */
const RELEASES = "https://github.com/karan-rajbhar/openscorer/releases";
const KEPT_SECONDS = 600;
/** No answer may mean that we asked too much. */
const UNKNOWN_SECONDS = 60;

interface App {
  version: string;
  url: string;
}

/**
 * The newest release. Its page is where `/latest` leads to, so the address
 * says which one it is: GitHub's API would answer sixty questions an hour,
 * shared with everybody whose servers have the same address as ours.
 */
async function askGitHub(): Promise<App | null> {
  try {
    const res = await fetch(`${RELEASES}/latest`, {
      method: "HEAD",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    const page = res.headers.get("location") ?? "";
    const version = /\/releases\/tag\/v(\d+(?:\.\d+)+)$/.exec(page)?.[1];
    return version
      ? { version, url: `${RELEASES}/download/v${version}/Scorer.apk` }
      : null;
  } catch {
    return null;
  }
}

let known: App | null = null;
let askAgainAt = 0;
let asking: Promise<void> | null = null;

async function newestAndroid(): Promise<App | null> {
  if (Date.now() < askAgainAt) return known;
  asking ??= askGitHub()
    .then((app) => {
      // No answer: the last one it named is still there to be had.
      known = app ?? known;
      askAgainAt =
        Date.now() + (known ? KEPT_SECONDS : UNKNOWN_SECONDS) * 1000;
    })
    .finally(() => {
      asking = null;
    });
  await asking;
  return known;
}

/**
 * GET /api/app/version: the newest app for Android phones and where to get
 * it, for one that asks whether it is. Public: nothing about who asks.
 */
export async function GET() {
  const android = await newestAndroid();
  return NextResponse.json(
    { android },
    {
      headers: {
        "Cache-Control": android
          ? `public, max-age=${KEPT_SECONDS}, s-maxage=${KEPT_SECONDS}`
          : "no-store",
      },
    },
  );
}
