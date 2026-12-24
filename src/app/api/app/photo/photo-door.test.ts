// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const players = vi.hoisted(() => ({ updateProfilePhoto: vi.fn() }));
const teams = vi.hoisted(() => ({ updateTeamLogo: vi.fn() }));
const clubs = vi.hoisted(() => ({
  updateClubLogo: vi.fn(),
  updateClubBanner: vi.fn(),
}));
const sponsors = vi.hoisted(() => ({ uploadSponsorLogo: vi.fn() }));
vi.mock("~/app/players/actions", () => players);
vi.mock("~/app/teams/actions", () => teams);
vi.mock("~/app/clubs/actions", () => clubs);
vi.mock("~/app/overlay/sponsor-actions", () => sponsors);

import { POST } from "./[kind]/route";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const APP = { authorization: "Bearer aaa.bbb.ccc", "content-type": "image/jpeg" };

function send(
  path: string,
  body: Uint8Array = JPEG,
  headers: Record<string, string> = APP,
) {
  const kind = path.split("?")[0]!;
  return POST(
    new NextRequest(`http://localhost/api/app/photo/${path}`, {
      method: "POST",
      headers,
      body: Buffer.from(body),
    }),
    { params: Promise.resolve({ kind }) },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  players.updateProfilePhoto.mockResolvedValue({ url: "https://p/1", error: null });
  teams.updateTeamLogo.mockResolvedValue({ data: "https://t/1", error: null });
  clubs.updateClubLogo.mockResolvedValue({ data: "https://c/1", error: null });
  clubs.updateClubBanner.mockResolvedValue({ data: null, error: "Not yours" });
  sponsors.uploadSponsorLogo.mockResolvedValue({
    data: [{ logo_url: "https://s/old" }, { logo_url: "https://s/new" }],
    error: null,
  });
});

describe("POST /api/app/photo/{kind}", () => {
  it("hands the bytes to the site's own upload and answers with the address", async () => {
    const res = await send("player");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: "https://p/1", error: null });
    const file = players.updateProfilePhoto.mock.calls[0]![0] as Blob;
    expect(file).toBeInstanceOf(Blob);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(JPEG);
  });

  it("says whose picture it is, and passes a refusal on", async () => {
    expect(await (await send("team?id=t-1")).json()).toEqual({ url: "https://t/1", error: null });
    expect(teams.updateTeamLogo).toHaveBeenCalledWith("t-1", expect.any(Blob));
    expect(await (await send("club?id=c_1")).json()).toEqual({ url: "https://c/1", error: null });
    expect(await (await send("banner?id=c_1")).json()).toEqual({ url: null, error: "Not yours" });
  });

  it("sends a sponsor's logo as the site's own form does, with its name and places", async () => {
    const res = await send("sponsor?id=c_1&scope=club&name=Ash%20%26%20Sons&slots=corner&slots=break&request_id=17_ab");
    // The new one is the last of the list.
    expect(await res.json()).toEqual({ url: "https://s/new", error: null });
    const form = sponsors.uploadSponsorLogo.mock.calls[0]![0] as FormData;
    const file = form.get("file") as Blob;
    form.delete("file");
    expect([...form.entries()]).toEqual([
      ["scope", "club"],
      ["scopeId", "c_1"],
      ["name", "Ash & Sons"],
      ["slots", "corner"],
      ["slots", "break"],
      ["request_id", "17_ab"],
    ]);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(JPEG);
  });

  it("leaves it to the site who may add a sponsor, and what is missing", async () => {
    sponsors.uploadSponsorLogo.mockResolvedValue({ data: null, error: "Give the sponsor a name" });
    const res = await send("sponsor?id=t-1");
    expect(await res.json()).toEqual({ url: null, error: "Give the sponsor a name" });
    const form = sponsors.uploadSponsorLogo.mock.calls[0]![0] as FormData;
    expect([form.get("scope"), form.get("name"), form.getAll("slots"), form.get("request_id")]).toEqual(["", "", [], ""]);
  });

  it("needs to know whose, and nothing else will do", async () => {
    for (const path of ["team", "team?id=", "club?id=a/b", "banner?id=..", "sponsor?scope=club&name=Ash", `team?id=${"x".repeat(200)}`]) {
      expect((await send(path)).status, path).toBe(400);
    }
    for (const path of ["nobody?id=1", "constructor?id=1", "toString"]) {
      expect((await send(path)).status, path).toBe(404);
    }
    expect(teams.updateTeamLogo).not.toHaveBeenCalled();
  });

  it("is for a signed-in app only, never for a site's cookie", async () => {
    const anonymous = { "content-type": APP["content-type"] };
    expect((await send("player", JPEG, anonymous)).status).toBe(401);
    expect((await send("player", JPEG, { ...anonymous, cookie: "__session=x" })).status).toBe(401);
    expect((await send("player", JPEG, { ...APP, authorization: "Basic x" })).status).toBe(401);
  });

  it("takes pictures only: a page elsewhere cannot send one without asking", async () => {
    for (const type of ["text/plain", "multipart/form-data; boundary=x", "image/svg+xml", ""]) {
      expect((await send("player", JPEG, { ...APP, "content-type": type })).status, type).toBe(415);
    }
  });

  it("stops reading what is too large", async () => {
    expect((await send("player", new Uint8Array(2 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await send("player", new Uint8Array(0))).status).toBe(400);
    expect(players.updateProfilePhoto).not.toHaveBeenCalled();
  });

  it("does not tell what went wrong inside", async () => {
    players.updateProfilePhoto.mockRejectedValue(new Error("secret detail"));
    const res = await send("player");
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret");
  });
});
