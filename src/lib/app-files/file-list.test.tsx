// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { AppFile, How } from "../../../mobile/src/files/app-files";

// As in `app-auction/run-page.test.tsx`: `@/` is not known here, and a phone's parts are plain elements.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { cleanup, fireEvent, render } = await import("@testing-library/react");

const APP = "../../../mobile";
/** Whether the sheet is up, and which file is on its way. */
const now = { up: true, files: undefined as string | undefined };
const said: string[] = [];
const sent: { how: How; there: () => boolean; done: () => void }[] = [];

interface RowOf { title: string; note?: string; lead?: ReactNode; disabled?: boolean; onPress: () => void }
const Row = ({ title, note, lead, disabled, onPress }: RowOf) => <button type="button" disabled={disabled} onClick={onPress}>{title}{note ? `: ${note}` : null}{lead}</button>;
const Nothing = () => null;

vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/react-native`, () => ({ View: Nothing, ActivityIndicator: () => " (turns)", AccessibilityInfo: { announceForAccessibility: (text: string) => void said.push(text) } }));
vi.doMock(`${APP}/node_modules/lucide-react-native/dist/esm/lucide-react-native.mjs`, () => ({ Download: Nothing, Share2: Nothing }));
vi.doMock("@/data/under-way", () => ({ useUnderWay: (pick: (all: object) => unknown) => pick(now) }));
vi.doMock("@/ui/list", () => ({ Row, List: ({ children }: { children: ReactNode }) => <section>{children}</section> }));
vi.doMock("@/ui/sheet", () => ({ useSheetUp: () => now.up }));
vi.doMock("@/ui/theme", () => ({ useColors: () => ({}) }));
vi.doMock(`${APP}/src/files/downloads`, () => ({ savesTo: "downloads" }));
vi.doMock(`${APP}/src/files/send-file`, () => ({
  doing: ({ from }: AppFile, how: How) => `${from as string} ${how}`,
  sendFile: (_: AppFile, how: How, asker: { there: () => boolean; done: () => void }) => { sent.push({ how, ...asker }); },
}));

interface ListOf { file: AppFile | null; onDone: () => void; busy?: boolean; waits?: string; children?: ReactNode }
const { FileList } = (await import("../../../mobile/src/files/file-list" as string)) as { FileList: ComponentType<ListOf> };

const file: AppFile = { kind: "pdf", called: "the report", note: "Every over", name: "Kites v Owls", from: "/m1.pdf" };
const done = vi.fn();
const list = (busy = false) => <FileList file={file} onDone={done} busy={busy}><Row title="Share the link" onPress={() => undefined} /></FileList>;
const rows = () => [...document.querySelectorAll("button")].map((row) => `${row.disabled ? "off " : ""}${row.textContent}`);
const tap = (title: string) => fireEvent.click([...document.querySelectorAll("button")].find((row) => row.textContent!.startsWith(title))!);

describe("the rows of a file", () => {
  beforeEach(() => {
    cleanup();
    Object.assign(now, { up: true, files: undefined });
    [sent.length, said.length] = [0, 0];
  });

  it("say which one is under way: the other waits, what else is there does not", () => {
    const page = render(list());
    expect(rows()).toEqual(["Share the report: Every over", "Download the report: Into your phone's Downloads", "Share the link"]);
    tap("Download");
    expect(sent).toMatchObject([{ how: "save", done }]);
    expect(said).toEqual(["Getting it ready"]);
    now.files = "/m1.pdf save";
    page.rerender(list());
    // No word of it changes, so nothing in the sheet moves.
    expect(rows()).toEqual(["off Share the report: Every over", "Download the report: Into your phone's Downloads (turns)", "Share the link"]);
    // Of another match: none of these turns, and they wait.
    now.files = "/m2.pdf save";
    page.rerender(list());
    expect(rows()).toEqual(["off Share the report: Every over", "off Download the report: Into your phone's Downloads", "Share the link"]);
  });

  it("wait for what still has to be sent, and say so", () => {
    const page = render(<FileList file={file} onDone={done} waits="Once every ball is sent"><Row title="Share the link" onPress={() => undefined} /></FileList>);
    expect(rows()).toEqual(["off Share the report: Once every ball is sent", "off Download the report: Once every ball is sent", "Share the link"]);
    page.rerender(list());
    expect(rows()[0]).toBe("Share the report: Every over");
  });

  it("know that their sheet goes down before it is gone: nothing may open on it then", () => {
    const page = render(list());
    tap("Share the report");
    expect(sent[0]!.there()).toBe(true);
    now.up = false;
    page.rerender(list());
    expect(sent[0]!.there()).toBe(false);
  });

  it("are gone with their sheet, or a step of it", () => {
    const page = render(list());
    tap("Share the report");
    page.unmount();
    expect(sent[0]!.there()).toBe(false);
  });

  it("leave the share sheet to what else is being shared", () => {
    const page = render(list());
    tap("Share the report");
    page.rerender(list(true));
    expect(sent[0]!.there()).toBe(false);
    expect(rows().slice(0, 2).every((row) => row.startsWith("off "))).toBe(true);
    page.rerender(list());
    expect(sent[0]!.there()).toBe(true);
  });
});
