// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppFile, How } from "../../../mobile/src/files/app-files";
import { useUnderWay } from "../../../mobile/src/data/under-way";

interface Said { kind: string; message: string; description?: string; action?: { label: string; onClick: () => void } }
interface Asker { there: () => boolean; done: () => void }

/** A phone, as far as files go. */
const phone = vi.hoisted(() => ({
  /** What lies in its cache, by address, and the folders there. */
  disk: new Map<string, string | Uint8Array>(),
  folders: new Set<string>(),
  full: false,
  /** With less room than a file needs a part of it is written, and nobody is told. */
  room: Infinity,
  /** How long a file takes to be written, in ms. */
  writes: 0,
  state: "active",
  ears: new Set<(state: string) => void>(),
  said: [] as Said[],
  /** Mistakes that were told to the server. */
  told: [] as string[],
  share: (async () => undefined) as (uri: string, how: object) => Promise<void>,
  downloads: null as { save: (...of: string[]) => Promise<string>; open: (...of: string[]) => Promise<boolean> } | null,
}));

vi.mock("../../../mobile/node_modules/expo-file-system", () => {
  class Entry {
    uri: string;
    constructor(...parts: (string | Entry)[]) { this.uri = parts.map((p) => (typeof p === "string" ? p : p.uri)).join("/"); }
    get name() { return this.uri.split("/").at(-1)!; }
  }
  class File extends Entry {
    get exists() { return phone.disk.has(this.uri); }
    get size() { return phone.disk.get(this.uri)?.length ?? 0; }
    async write(content: Uint8Array) {
      if (phone.full) throw new Error("write failed: ENOSPC (No space left on device)");
      const folder = this.uri.slice(0, this.uri.lastIndexOf("/"));
      if (!phone.folders.has(folder)) throw new Error("No such folder");
      // Its folder may be cleared in between, and is there again with it.
      if (phone.writes) await new Promise((ok) => { setTimeout(ok, phone.writes); });
      new Directory(folder).create();
      phone.disk.set(this.uri, content.slice(0, phone.room));
    }
  }
  class Directory extends Entry {
    get exists() { return phone.folders.has(this.uri); }
    create() {
      this.uri.split("/").forEach((_, i, all) => phone.folders.add(all.slice(0, i + 1).join("/")));
    }
    list() { return [...phone.folders].filter((f) => f.startsWith(`${this.uri}/`) && !f.slice(this.uri.length + 1).includes("/")).map((f) => new Directory(f)); }
    delete() {
      if (!this.exists) throw new Error("No such folder");
      const inIt = (uri: string) => uri === this.uri || uri.startsWith(`${this.uri}/`);
      phone.folders.forEach((uri) => { if (inIt(uri)) phone.folders.delete(uri); });
      phone.disk.forEach((_, uri) => { if (inIt(uri)) phone.disk.delete(uri); });
    }
  }
  return { File, Directory, Paths: { cache: new Directory("file:///cache") } };
});
vi.mock("../../../mobile/node_modules/expo-sharing", () => ({ shareAsync: (uri: string, how: object) => phone.share(uri, how) }));
vi.mock("../../../mobile/node_modules/react-native", () => ({
  AppState: {
    get currentState() { return phone.state; },
    addEventListener: (_: string, ear: (state: string) => void) => {
      phone.ears.add(ear);
      return { remove: () => phone.ears.delete(ear) };
    },
  },
}));
vi.mock("../../../mobile/src/files/downloads", () => ({ get downloads() { return phone.downloads; } }));
vi.mock("../../../mobile/src/bridge/toast", () => {
  const say = (kind: string) => (message: string, more?: object) => void phone.said.push({ kind, message, ...more });
  return { toast: Object.assign(say("plain"), { success: say("success"), error: say("error"), info: say("info") }) };
});
vi.mock("~/lib/report-error", () => ({
  describeError: (error: Error) => ({ message: error.message }),
  reportClientError: ({ message }: { message: string }) => void phone.told.push(message),
}));

// In a variable, or the phone's types would come along and change the site's.
const SEND = "../../../mobile/src/files/send-file";
const { sendFile, clearFiles } = (await import(SEND)) as { sendFile: (file: AppFile, how: How, from?: Asker) => Promise<void>; clearFiles: () => void };

const PDF = { "content-type": "application/pdf", "content-disposition": "inline; filename=\"report.pdf\"; filename*=UTF-8''Kites%20v%20Owls%2C%2020%20Jul%202026.pdf" };
const report: AppFile = { kind: "pdf", called: "the report", note: "", name: "Kites v Owls", from: "/matches/m1/report.pdf?tz=Asia%2FKolkata", state: "live 41/1/36" };
const NAME = "Kites v Owls, 20 Jul 2026.pdf";

/** What the site was asked for, in order, and how it answers: after `takes`, unless it is given up. */
let asked: string[] = [];
let takes = 0;
let answer: () => Response;
/** What went into the share sheet. */
let shared: { uri: string; how: object }[] = [];

/** The sheet with the rows. */
const sheet = () => {
  const up = { is: true };
  return { is: up, there: () => up.is, done: vi.fn(() => { up.is = false; }) };
};
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const underWay = () => useUnderWay.getState().files;
const goTo = (state: string) => {
  phone.state = state;
  phone.ears.forEach((ear) => ear(state));
};
const inCache = () => [...phone.disk.keys()];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-20T18:00:00Z"));
  phone.disk.clear();
  phone.folders.clear();
  Object.assign(phone, {
    full: false, room: Infinity, writes: 0, state: "active", said: [], told: [],
    share: async (uri: string, how: object) => { shared.push({ uri, how }); },
    downloads: { save: vi.fn(async () => "content://media/external/downloads/7"), open: vi.fn(async () => true) },
  });
  phone.ears.clear();
  [asked, shared, takes] = [[], [], 0];
  answer = () => new Response("%PDF-1.3 of now", { headers: PDF });
  vi.stubGlobal("fetch", (path: string, { signal }: { signal: AbortSignal }) => {
    asked.push(path);
    return new Promise<Response>((ok, no) => {
      const reply = () => { try { ok(answer()); } catch (error) { no(error as Error); } };
      signal.addEventListener("abort", () => no(new Error("fetch failed: The operation was aborted.")));
      if (takes) setTimeout(reply, takes);
      else reply();
    });
  });
  // What it remembers of the test before.
  clearFiles();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("sharing a file", () => {
  it("puts it into the phone's share sheet under its real name, and only then puts ours away", async () => {
    const from = sheet();
    let close!: () => void;
    phone.share = (uri, how) => { shared.push({ uri, how }); return new Promise((ok) => { close = ok; }); };
    const sent = sendFile(report, "share", from);
    await pass(1);
    expect(asked).toEqual([report.from]);
    expect(shared).toEqual([{ uri: expect.stringMatching(new RegExp(`^file:///cache/files/\\d+/${NAME}$`)) as string, how: { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Share the report" } }]);
    expect(new TextDecoder().decode(phone.disk.get(shared[0]!.uri) as Uint8Array)).toBe("%PDF-1.3 of now");
    // An iPhone's share sheet stands on ours.
    expect(from.done).not.toHaveBeenCalled();
    close();
    await sent;
    expect(from.done).toHaveBeenCalledTimes(1);
    expect(phone.said).toEqual([]);
  });

  it("writes what the app makes itself, and asks nobody", async () => {
    await sendFile({ kind: "csv", called: "the squad list", note: "", name: "Harvest Cup squads.csv", from: () => "\ufeffTeam,Player\r\n" }, "share", sheet());
    expect(asked).toEqual([]);
    expect(shared).toMatchObject([{ uri: expect.stringMatching(/\/Harvest Cup squads\.csv$/) as string, how: { mimeType: "text/csv", UTI: "public.comma-separated-values-text" } }]);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(phone.disk.get(shared[0]!.uri) as Uint8Array)).toBe("\ufeffTeam,Player\r\n");
  });

  it("says so when the phone cannot, and can be tried again", async () => {
    const from = sheet();
    phone.share = async () => { throw new Error("Failed to share the file"); };
    await sendFile(report, "share", from);
    expect(phone.said).toMatchObject([{ kind: "error", message: "Could not share the report" }]);
    expect(phone.told).toHaveLength(1);
    expect(from.done).not.toHaveBeenCalled();
    expect(underWay()).toBeUndefined();
  });
});

describe("downloading a file", () => {
  it("puts it into Downloads, says so, and opens it from there", async () => {
    const from = sheet();
    await sendFile(report, "save", from);
    expect(phone.downloads!.save).toHaveBeenCalledExactlyOnceWith(inCache()[0], NAME, "application/pdf");
    expect(shared).toEqual([]);
    expect(from.done).toHaveBeenCalledTimes(1);
    expect(phone.said).toMatchObject([{ kind: "success", message: "Saved in Downloads", action: { label: "Open" } }]);
    phone.said[0]!.action!.onClick();
    await pass(1);
    expect(phone.downloads!.open).toHaveBeenCalledExactlyOnceWith("content://media/external/downloads/7", "application/pdf");
    expect(phone.said).toHaveLength(1);
  });

  it("says where it is when nothing on the phone opens it", async () => {
    await sendFile(report, "save", sheet());
    for (const open of [async () => false, async () => { throw new Error("no activity"); }]) {
      phone.downloads!.open = open;
      phone.said[0]!.action!.onClick();
      await pass(1);
      expect(phone.said.at(-1)).toMatchObject({ message: "No app on this phone opens it", description: "The file is in your Downloads." });
    }
  });

  it("says so when it does not fit", async () => {
    const from = sheet();
    phone.downloads!.save = async () => { throw new Error("ENOSPC"); };
    await sendFile(report, "save", from);
    expect(phone.said).toEqual([{ kind: "error", message: "Could not save the report", description: "Your phone may be full. You can still share it." }]);
    expect(phone.told).toEqual(["File not saved: ENOSPC"]);
    expect(from.done).not.toHaveBeenCalled();
  });

  // An iPhone, and Android before 10: an app has no such place there.
  it("opens the share sheet where there is no Downloads", async () => {
    phone.downloads = null;
    const from = sheet();
    await sendFile(report, "save", from);
    expect(shared).toHaveLength(1);
    expect(from.done).toHaveBeenCalledTimes(1);
  });
});

describe("a file fetched a moment ago", () => {
  it("is not fetched again to do the other thing with it", async () => {
    await sendFile(report, "share", sheet());
    await pass(60_000);
    await sendFile(report, "save", sheet());
    expect(asked).toHaveLength(1);
    expect(phone.downloads!.save).toHaveBeenCalledWith(shared[0]!.uri, NAME, "application/pdf");
  });

  it("is, once it is older, holds another score, or the phone has cleared it away", async () => {
    await sendFile(report, "share", sheet());
    await sendFile({ ...report, state: "live 45/1/37" }, "share", sheet());
    expect(asked).toHaveLength(2);
    phone.disk.clear();
    await sendFile(report, "share", sheet());
    expect(asked).toHaveLength(3);
    await pass(3 * 60_000);
    await sendFile(report, "share", sheet());
    expect(asked).toHaveLength(4);
  });

  // A club's: a wrong figure is put right, and the file is wanted again.
  it("is fetched again when nothing tells an old one from a new one", async () => {
    const club: AppFile = { kind: "pdf", called: "the PDF", note: "", name: "Kites statistics", from: "/clubs/c1/stats-report.pdf" };
    await sendFile(club, "share", sheet());
    await pass(30_000);
    await sendFile(club, "share", sheet());
    expect(asked).toHaveLength(2);
  });

  it("goes from the cache after an hour, when the app it went to has read it", async () => {
    const now = Date.now();
    const old = (name: string) => `file:///cache/files/${name}`;
    const names = { an_hour: String(now - 61 * 60_000), just: String(now - 10 * 60_000), ahead: String(now + 60_000), odd: "x" };
    for (const name of Object.values(names)) {
      ["file:///cache/files", old(name)].forEach((f) => phone.folders.add(f));
      phone.disk.set(`${old(name)}/a.pdf`, "old");
    }
    await sendFile(report, "share", sheet());
    expect(inCache()).toEqual([`${old(names.just)}/a.pdf`, shared[0]!.uri]);
  });
});

describe("while it is on its way", () => {
  it("a second tap does nothing, and the row says it is under way", async () => {
    takes = 5_000;
    const from = sheet();
    const taps = [sendFile(report, "share", from), sendFile(report, "share", from), sendFile(report, "save", from)];
    // Not only "the report": the match they look at next has one too.
    expect(underWay()).toBe(`${report.from} share`);
    await pass(5_000);
    await Promise.all(taps);
    expect(asked).toHaveLength(1);
    expect(shared).toHaveLength(1);
    expect(phone.downloads!.save).not.toHaveBeenCalled();
    expect(underWay()).toBeUndefined();
  });

  it("the sheet can be closed: nothing opens over what they do now, they are asked", async () => {
    takes = 5_000;
    const from = sheet();
    const sent = sendFile(report, "share", from);
    from.is.is = false;
    await pass(5_000);
    await sent;
    expect(shared).toEqual([]);
    expect(from.done).not.toHaveBeenCalled();
    expect(phone.said).toMatchObject([{ kind: "success", message: "The report is ready", description: NAME, action: { label: "Share" } }]);
    phone.said[0]!.action!.onClick();
    await pass(1);
    expect(shared).toHaveLength(1);
    expect(asked).toHaveLength(1);
  });

  it("the message waits for another file that is on its way by then: it is gone with the tap", async () => {
    takes = 5_000;
    const from = sheet();
    const sent = sendFile(report, "share", from);
    from.is.is = false;
    await pass(5_000);
    await sent;
    void sendFile({ ...report, from: "/matches/m2/report.pdf" }, "save", sheet());
    phone.said[0]!.action!.onClick();
    await pass(4_000);
    expect(shared).toEqual([]);
    await pass(10_000);
    expect(phone.downloads!.save).toHaveBeenCalledTimes(1);
    expect(shared).toHaveLength(1);
    expect(asked).toHaveLength(2);
  });

  it("a download is saved with the sheet closed, and leaves the next sheet alone", async () => {
    takes = 5_000;
    const from = sheet();
    const sent = sendFile(report, "save", from);
    from.is.is = false;
    await pass(5_000);
    await sent;
    expect(phone.said).toMatchObject([{ message: "Saved in Downloads" }]);
    expect(from.done).not.toHaveBeenCalled();
  });

  it.each(["share", "save"] as const)("another app may be in front (%s): it is shown when they are back", async (how) => {
    takes = 5_000;
    void sendFile(report, how, sheet());
    goTo("background");
    await pass(60_000);
    expect([shared, phone.said]).toEqual([[], []]);
    goTo("inactive");
    await pass(1);
    expect([shared, phone.said]).toEqual([[], []]);
    goTo("active");
    await pass(1);
    expect(shared.length + phone.said.length).toBe(1);
    expect(phone.ears.size).toBe(0);
  });
});

describe("a file that does not come", () => {
  const why = async (from = sheet()) => {
    await sendFile(report, "share", from);
    // The sheet stays for another try, and nothing half done is left behind.
    expect(from.done).not.toHaveBeenCalled();
    expect(inCache()).toEqual([]);
    expect(underWay()).toBeUndefined();
    const { kind, message, description } = phone.said.at(-1)!;
    expect([kind, message]).toEqual(["error", "Could not get the report"]);
    return description;
  };

  it("in 40 seconds", async () => {
    takes = 60_000;
    const said = why();
    await pass(39_900);
    expect(phone.said).toEqual([]);
    await pass(200);
    expect(await said).toBe("It took too long. Try again.");
    await pass(60_000);
    expect(shared).toEqual([]);
    expect(phone.told).toEqual([]);
  });

  it("without a network", async () => {
    answer = () => { throw new TypeError("fetch failed: java.net.UnknownHostException"); };
    expect(await why()).toBe("Check your connection and try again.");
    expect(phone.told).toEqual([]);
  });

  it("because the line went half way through it", async () => {
    answer = () => new Response(new ReadableStream({
      start(half) { half.enqueue(new Uint8Array(20)); },
      pull(half) { half.error(new Error("java.io.EOFException")); },
    }), { headers: { "content-type": "application/pdf" } });
    expect(await why()).toBe("Check your connection and try again.");
    expect(phone.told).toEqual([]);
  });

  it("because it is not there, or not for them", async () => {
    answer = () => new Response("There is no such match.", { status: 404 });
    expect(await why()).toBe("It is not there any more, or you may not see it.");
    expect(phone.told).toEqual([]);
  });

  it("because the site is broken, or answers with a page", async () => {
    for (const broken of [new Response("Sorry", { status: 500 }), new Response("<html>", { headers: { "content-type": "text/html" } })]) {
      answer = () => broken;
      expect(await why()).toMatch(/mistake on our side/);
    }
    expect(phone.told).toHaveLength(2);
  });

  it("because the app cannot make it: what goes into it may have to be read first", async () => {
    const made = (from: AppFile["from"]) => sendFile({ kind: "csv", called: "the squad list", note: "", name: "Harvest Cup squads", from }, "share", sheet());
    await made(async () => { throw new TypeError("fetch failed: timeout"); });
    await made(async () => { throw new TypeError("undefined is not an object"); });
    expect(phone.said.map((s) => `${s.message}: ${s.description}`)).toEqual([
      "Could not get the squad list: Check your connection and try again.",
      expect.stringMatching(/^Could not get the squad list: This is a mistake on our side/),
    ]);
    // Only what we have to mend.
    expect(phone.told).toHaveLength(1);
  });

  it("because the phone is full", async () => {
    phone.full = true;
    expect(await why()).toBe("Your phone may be full.");
  });

  it("because only a part of it went in: half a report is never sent, nor kept", async () => {
    phone.room = 6;
    await sendFile(report, "share", sheet());
    expect(shared).toEqual([]);
    expect(phone.said).toMatchObject([{ message: "Could not get the report", description: "Your phone may be full." }]);
    phone.room = Infinity;
    await sendFile(report, "share", sheet());
    expect(shared).toHaveLength(1);
    expect(phone.disk.get(shared[0]!.uri)).toHaveLength("%PDF-1.3 of now".length);
  });
});

describe("signing out", () => {
  it("leaves nothing for the next person, not even from before the app was closed", async () => {
    phone.folders.add("file:///cache/files").add("file:///cache/files/1");
    phone.disk.set("file:///cache/files/1/Club statistics.pdf", "private");
    await sendFile(report, "share", sheet());
    clearFiles();
    expect(inCache()).toEqual([]);
    await sendFile(report, "share", sheet());
    expect(asked).toHaveLength(2);
    clearFiles();
    // Nothing there: nothing to do.
    clearFiles();
  });

  it("ends what is on its way, and nobody is told", async () => {
    takes = 5_000;
    const from = sheet();
    const sent = sendFile(report, "share", from);
    await pass(1_000);
    clearFiles();
    await sent;
    await pass(60_000);
    expect([shared, phone.said, inCache()]).toEqual([[], [], []]);
    expect(from.done).not.toHaveBeenCalled();
    expect(underWay()).toBeUndefined();
  });

  it("while it is being written: it is not there after all", async () => {
    phone.writes = 1_000;
    const sent = sendFile(report, "share", sheet());
    await pass(500);
    clearFiles();
    await pass(500);
    await sent;
    expect([shared, phone.said, inCache()]).toEqual([[], [], []]);
  });

  it("while another app is in front: it is not shown to whoever comes back", async () => {
    const sent = sendFile(report, "share", sheet());
    goTo("background");
    await pass(1);
    clearFiles();
    goTo("active");
    await sent;
    expect([shared, phone.said, inCache()]).toEqual([[], [], []]);
  });
});
