// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeMatch } from "~/test/factories";

/** What can be drawn and sent on this phone, and what was. */
const phone = vi.hoisted(() => ({ draws: true, sends: true, shared: [] as object[], said: [] as string[], told: [] as string[] }));

const APP = "../../../mobile";
vi.doMock(`${APP}/node_modules/react-native`, () => ({ Share: { share: async ({ message }: { message: string }) => void phone.said.push(message) } }));
vi.doMock(`${APP}/node_modules/react-native-view-shot`, () => ({
  captureRef: async (_view: unknown, { format, fileName }: { format: string; fileName: string }) => {
    if (!phone.draws) throw new Error("Failed to capture view snapshot");
    return `file:///cache/${fileName}.${format}`;
  },
}));
vi.doMock(`${APP}/node_modules/expo-sharing`, () => ({
  shareAsync: async (uri: string, how: object) => {
    if (!phone.sends) throw new Error("Sharing is not available");
    phone.shared.push({ uri, ...how });
  },
}));
vi.doMock("@/bridge/env", () => ({ SITE_URL: "https://site.test" }));
vi.doMock("@/share/send-picture", () => vi.importActual(`${APP}/src/share/send-picture`));
vi.doMock("~/lib/report-error", () => ({ describeError: ({ message }: Error) => ({ message }), reportClientError: ({ message }: { message: string }) => void phone.told.push(message) }));

type Send = (view: object, ...of: unknown[]) => Promise<void>;
const load = async <Of,>(file: string) => (await import(/* @vite-ignore */ `${APP}/src/${file}`)) as Of;
const { sharePicture } = await load<{ sharePicture: Send }>("matches/share");
const { shareTable } = await load<{ shareTable: Send }>("tournaments/share");
const { sendPicture } = await load<{ sendPicture: Send }>("share/send-picture");

const view = { current: null };
const match = makeMatch({ id: "m1", status: "scheduled" });
const PICTURES: [string, () => Promise<void>, { file: string; title: string; instead: string }][] = [
  ["the score", () => sharePicture(view, match), { file: "score", title: "Share the score", instead: "https://site.test/matches/m1" }],
  ["the player of the match", () => sharePicture(view, match, "Asha Rao: 64*"), { file: "player-of-the-match", title: "Share the player of the match", instead: "Asha Rao: 64*" }],
  ["the table", () => shareTable(view, { id: "t1", name: "Harvest Cup" }), { file: "table", title: "Share the table", instead: "Harvest Cup\nhttps://site.test/tournaments/t1?tab=standings" }],
  ["any other", () => sendPicture(view, "the sale", async () => void phone.said.push("Asha Rao sold to Lions")), { file: "sale", title: "Share the sale", instead: "Asha Rao sold to Lions" }],
];

beforeEach(() => { Object.assign(phone, { draws: true, sends: true, shared: [], said: [], told: [] }); });

describe.each(PICTURES)("the picture of %s", (_, send, { file, title, instead }) => {
  it("goes into the phone's share sheet, by its name", async () => {
    await send();
    expect(phone.shared).toEqual([{ uri: `file:///cache/${file}.png`, mimeType: "image/png", UTI: "public.png", dialogTitle: title }]);
    expect([phone.said, phone.told]).toEqual([[], []]);
  });

  it.each([["cannot be drawn", { draws: false }], ["cannot be sent", { sends: false }]])("%s: its link goes, and we hear of it", async (_why, fails) => {
    Object.assign(phone, fails);
    await send();
    expect(phone.shared).toEqual([]);
    expect(phone.said).toEqual([expect.stringContaining(instead)]);
    expect(phone.told).toEqual([expect.stringMatching(/^Share .+: (Failed to capture|Sharing is not)/)]);
  });
});
