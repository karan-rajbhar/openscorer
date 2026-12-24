import { NextResponse, type NextRequest } from "next/server";
import { updateClubBanner, updateClubLogo } from "~/app/clubs/actions";
import { uploadSponsorLogo } from "~/app/overlay/sponsor-actions";
import { updateProfilePhoto } from "~/app/players/actions";
import { updateTeamLogo } from "~/app/teams/actions";
import { readCappedBytes } from "~/lib/api-request";
import { bearerToken } from "~/lib/bearer-token";

/**
 * POST /api/app/photo/{kind}?id=...: a phone app sends a picture, as its
 * bytes: JSON (`../../[area]/[name]`) has no room for one. The website's own
 * upload does the rest: who may, what the bytes are, how large, how many a
 * day. `{ url, error }` out, one of them null. A sponsor's logo is new, not
 * in place of another, so its name and places come along, and the id of the
 * request, which may be sent twice
 * (`sponsor?id=&scope=club|tournament&name=&slots=&request_id=`).
 *
 * As with the actions: do not rename a kind while an app that sends it is in
 * use.
 */

type Saved = { url: string | null; error: string | null };
type Upload = (file: Blob, id: string, asked: URLSearchParams) => Promise<Saved>;

const saved = async (
  upload: Promise<{ data: string | null; error: string | null }>,
): Promise<Saved> => {
  const { data, error } = await upload;
  return { url: data, error };
};

/** As the site's own form sends it; what is missing or wrong, it says itself. */
const sponsor: Upload = async (file, id, asked) => {
  const form = new FormData();
  form.set("scope", asked.get("scope") ?? "");
  form.set("scopeId", id);
  form.set("name", asked.get("name") ?? "");
  for (const slot of asked.getAll("slots")) form.append("slots", slot);
  form.set("request_id", asked.get("request_id") ?? "");
  form.set("file", file);
  const { data, error } = await uploadSponsorLogo(form);
  return { url: data?.at(-1)?.logo_url ?? null, error };
};

const KINDS = new Map<string, Upload>([
  ["player", (file) => updateProfilePhoto(file as File)],
  ["team", (file, id) => saved(updateTeamLogo(id, file as File))],
  ["club", (file, id) => saved(updateClubLogo(id, file as File))],
  ["banner", (file, id) => saved(updateClubBanner(id, file as File))],
  ["sponsor", sponsor],
]);

/** Somebody's own photo: whose it is, is who sends it. */
const OWN = "player";
const ID = /^[\w-]{1,128}$/;
const PICTURE = /^image\/(?:jpeg|png|webp)$/i;
/** The app sends 512 px a side, a banner 1600: well under this. */
const MAX_BYTES = 2 * 1024 * 1024;

const NO_STORE = { "Cache-Control": "no-store" };
const refuse = (status: number, error: string) =>
  NextResponse.json({ error }, { status, headers: NO_STORE });

/** Why it is not even read, or whose picture it is. */
function whose(request: NextRequest, kind: string): NextResponse | string {
  const type = request.headers.get("content-type") ?? "";
  if (!PICTURE.test(type)) return refuse(415, "unsupported_media_type");
  const id = request.nextUrl.searchParams.get("id") ?? "";
  return kind === OWN || ID.test(id) ? id : refuse(400, "bad_id");
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ kind: string }> },
) {
  // The site's cookie is of no use here: only the app's token is.
  if (!bearerToken(request.headers.get("authorization"))) {
    return refuse(401, "not_authenticated");
  }
  const { kind } = await context.params;
  const upload = KINDS.get(kind);
  if (!upload) return refuse(404, "unknown_kind");
  const id = whose(request, kind);
  if (id instanceof NextResponse) return id;

  const bytes = await readCappedBytes(request, MAX_BYTES);
  if (!bytes) return refuse(413, "too_large");
  if (bytes.length === 0) return refuse(400, "empty");
  try {
    const { url, error } = await upload(new Blob([bytes]), id, request.nextUrl.searchParams);
    return NextResponse.json({ url, error }, { headers: NO_STORE });
  } catch (err) {
    console.error(`app photo ${kind} failed:`, err);
    return refuse(500, "server_error");
  }
}
