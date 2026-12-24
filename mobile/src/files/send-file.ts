import { Directory, File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { inFront } from "../bridge/in-front";
import { toast } from "../bridge/toast";
import { afterThat, once } from "../data/under-way";
import { isOurFault, whyFailed } from "../ui/load-state";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { describeError, reportClientError } from "~/lib/report-error";
import { nameOf, type AppFile, type How, type Kind } from "./app-files";
import { downloads } from "./downloads";

const TYPE: Record<Kind, { mimeType: string; UTI: string }> = {
  pdf: { mimeType: "application/pdf", UTI: "com.adobe.pdf" },
  csv: { mimeType: "text/csv", UTI: "public.comma-separated-values-text" },
  json: { mimeType: "application/json", UTI: "public.json" },
};

/** The site's server may have to wake up first. */
const TIMEOUT_MS = 40_000;
/** Shared and then downloaded, a file comes once. No longer than this: what is put right has to be in it. */
const KEPT_MS = 2 * 60_000;
/** Of one that has no `state`: only for the message that it is ready. */
const NO_STATE_MS = 15_000;
/** Until then the app it was sent to may still be reading it. */
const OLD_MS = 60 * 60_000;
/** Long enough to be seen and tapped. */
const STAYS_MS = 8_000;

interface Got { uri: string; name: string }
const kept = new Map<string, Got & { at: number }>();
let request: AbortController | null = null;
/** One more with each signing out: what was asked for before that is for nobody now. */
let turn = 0;

const folder = () => new Directory(Paths.cache, "files");

/** What did not work and why, in our own words. */
class Failed extends Error {
  constructor(readonly what: "get" | "save" | "share", readonly why: string) {
    super(why);
  }
}

const tell = (what: string, error: unknown) => {
  const { message, stack } = describeError(error);
  reportClientError({ kind: "error", message: `File not ${what}: ${message}`, stack });
};

function wipe(): void {
  kept.clear();
  try {
    if (folder().exists) folder().delete();
  } catch (error) {
    tell("cleared", error);
  }
}

/** Signing out: a private club's figures are not left for the next person, and what is on its way ends. */
export function clearFiles(): void {
  turn++;
  request?.abort();
  wipe();
}

function clearOld(): void {
  for (const one of folder().list()) {
    const age = Date.now() - Number(one.name);
    if (!(age >= 0 && age < OLD_MS)) one.delete();
  }
}

async function write(name: string, content: string | Uint8Array): Promise<Got> {
  try {
    // One of its own for each: two of the same name may be read by other apps at once.
    const place = new Directory(folder(), String(Date.now()));
    place.create({ intermediates: true, idempotent: true });
    clearOld();
    const file = new File(place, name);
    const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
    await file.write(bytes);
    // With little room left a phone may write a part of it, and says nothing.
    if (file.size !== bytes.length) throw new Error(`${file.size} of ${bytes.length} bytes`);
    return { uri: file.uri, name };
  } catch (error) {
    tell("written", error);
    throw new Failed("get", "Your phone may be full.");
  }
}

async function fetched(path: string, { mimeType }: { mimeType: string }): Promise<{ content: Uint8Array; sent: string | null }> {
  const stop = (request = new AbortController());
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, { signal: stop.signal });
    if (res.status === 404) throw new Failed("get", "It is not there any more, or you may not see it.");
    const type = res.headers.get("content-type");
    // A page that says it is sorry is no report.
    if (!res.ok || !type?.startsWith(mimeType)) throw new Error(`${res.status} ${type} for ${path}`);
    // It answered, and the line went before all of it was here.
    const content = await res.arrayBuffer().catch(() => null);
    if (!content) throw new Error(NETWORK_ERROR_MESSAGE);
    return { content: new Uint8Array(content), sent: res.headers.get("content-disposition") };
  } catch (error) {
    // By our own clock: a request that is given up is worded like a lost line.
    throw stop.signal.aborted ? new Failed("get", "It took too long. Try again.") : error;
  } finally {
    clearTimeout(timer);
    request = null;
  }
}

async function get(file: AppFile): Promise<Got> {
  const { from, state } = file;
  if (typeof from === "function") return write(nameOf(file, null), await from());
  const key = `${from} ${state}`;
  const had = kept.get(key);
  if (had && Date.now() - had.at < (state === undefined ? NO_STATE_MS : KEPT_MS) && new File(had.uri).exists) return had;
  const now = turn;
  const { content, sent } = await fetched(from, TYPE[file.kind]);
  // Not even for a moment.
  if (now !== turn) throw new Failed("get", "");
  const got = await write(nameOf(file, sent), content);
  kept.set(key, { ...got, at: Date.now() });
  return got;
}

async function open(address: string, kind: Kind): Promise<void> {
  if (await downloads!.open(address, TYPE[kind].mimeType).catch(() => false)) return;
  toast.info("No app on this phone opens it", { description: "The file is in your Downloads." });
}

/** What is under way (`useUnderWay`, "files"). By where it comes from: the next match has a report too. */
export const doing = ({ from, name }: Pick<AppFile, "from" | "name">, how: How) => `${typeof from === "string" ? from : name} ${how}`;

/** Where a file was asked for: whether that sheet is still up, and how it goes once the file is out. */
interface Asker { there: () => boolean; done: () => void }
const A_TOAST: Asker = { there: () => true, done: () => undefined };

/**
 * Gets a file, then hands it to the phone's share sheet or puts it into its
 * Downloads. One at a time in the whole app. It goes on when the sheet it was
 * asked for in is closed: then nothing opens by itself any more, a message
 * offers it.
 */
export const sendFile = (file: AppFile, how: How, { there, done }: Asker = A_TOAST): Promise<void> =>
  once("files", doing(file, how), async () => {
    const now = turn;
    const { called, kind } = file;
    try {
      const { uri, name } = await get(file);
      if (how === "save" && downloads) {
        const address = await downloads.save(uri, name, TYPE[kind].mimeType).catch((error: unknown) => {
          tell("saved", error);
          throw new Failed("save", "Your phone may be full. You can still share it.");
        });
        await inFront();
        if (there()) done();
        toast.success("Saved in Downloads", { duration: STAYS_MS, action: { label: "Open", onClick: () => void open(address, kind) } });
        return;
      }
      await inFront();
      if (now !== turn) return;
      if (!there()) {
        toast.success(`${called.replace(/^t/, "T")} is ready`, { description: name, duration: STAYS_MS, action: { label: "Share", onClick: () => void afterThat("files").then(() => sendFile(file, "share")) } });
        return;
      }
      await shareAsync(uri, { ...TYPE[kind], dialogTitle: `Share ${called}` }).catch((error: unknown) => {
        tell("shared", error);
        throw new Failed("share", "Try again.");
      });
      // An iPhone's share sheet stands on ours: it goes only now.
      done();
    } catch (error) {
      if (!(error instanceof Failed) && isOurFault(error)) tell("made", error);
      await inFront();
      if (now !== turn) return;
      const { what, why } = error instanceof Failed ? error : { what: "get", why: whyFailed(error) };
      toast.error(`Could not ${what} ${called}`, { description: why });
    } finally {
      // Written while they signed out.
      if (now !== turn) wipe();
    }
  });
