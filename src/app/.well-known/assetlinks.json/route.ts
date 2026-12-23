import { ASSET_LINKS } from "~/lib/app-links/asset-links";

/** GET /.well-known/assetlinks.json: lets the Android app open our links. */
export function GET() {
  return Response.json(ASSET_LINKS, {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
