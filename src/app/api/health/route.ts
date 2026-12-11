import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      // The build this server runs: a page from an older one (an installed
      // app kept open across a deploy) reloads (`isStaleBuild`).
      build: process.env.NEXT_PUBLIC_BUILD_ID ?? null,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    },
    { status: 200 },
  );
}
