import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/lib/firebase/config", () => ({ useFirebaseEmulators: false }));

/** The phone's request object, answered by the test. */
class Question {
  static all: Question[] = [];
  static get last() { return this.all.at(-1)!; }
  timeout = 0;
  status = 0;
  asked = "";
  over = false;
  onloadend: (() => void) | null = null;
  open(method: string, url: string) { this.asked = `${method} ${url}`; }
  send() { Question.all.push(this); }
  end(status: number) {
    if (this.over) return;
    this.over = true;
    this.status = status;
    this.onloadend?.();
  }
  abort() { this.end(0); }
  /** Nothing came in the time it was given. */
  late() { vi.advanceTimersByTime(this.timeout); this.end(0); }
}

const phone = { online: true, hidden: false };
let line: typeof import("../../../mobile/src/matches/line");
let signals: typeof import("../../../mobile/src/bridge/signals");
const changed = vi.fn();
const pass = (ms: number) => void vi.advanceTimersByTime(ms);
const say = (type: string, to: Partial<typeof phone>) => { Object.assign(phone, to); signals.send(type); };

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("XMLHttpRequest", Question);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => phone.online);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => (phone.hidden ? "hidden" : "visible"));
  Object.assign(phone, { online: true, hidden: false });
  Question.all = [];
  changed.mockClear();
  vi.resetModules();
  signals = await import("../../../mobile/src/bridge/signals");
  line = await import("../../../mobile/src/matches/line");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the line live scores come by", () => {
  it("is asked now and then whether the database's computer answers, whatever that says", () => {
    line.watchLine(changed);
    pass(9_999);
    expect(Question.all).toHaveLength(0);
    pass(1);
    expect(Question.last.asked).toBe("HEAD https://firestore.googleapis.com/");
    Question.last.end(404);
    expect(line.lineDown()).toBe(false);
    pass(10_000);
    expect(Question.all).toHaveLength(2);
    expect(changed).not.toHaveBeenCalled();
  });

  it("is down when nothing comes through, and up with the next answer", () => {
    line.watchLine(changed);
    pass(10_000);
    expect(Question.last.timeout).toBe(5_000);
    Question.last.late();
    expect(line.lineDown()).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    pass(3_000);
    expect(Question.all).toHaveLength(2);
    Question.last.end(404);
    expect(line.lineDown()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("is not down for a connection the other side had closed: that fails at once, and is asked again on a new one", () => {
    line.watchLine(changed);
    pass(10_000);
    Question.last.end(0);
    expect(Question.all).toHaveLength(2);
    Question.last.end(404);
    expect(changed).not.toHaveBeenCalled();
    // Twice in a row is no accident.
    pass(10_000);
    Question.last.end(0);
    Question.last.end(0);
    expect(Question.all).toHaveLength(4);
    expect(line.lineDown()).toBe(true);
  });

  it("is up as soon as something has come over it, and is asked again when it is time", () => {
    line.watchLine(changed);
    pass(10_000);
    Question.last.late();
    pass(3_000);
    expect(Question.all).toHaveLength(2);
    line.cameThrough();
    expect(line.lineDown()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
    // The question that was still on its way says nothing any more.
    pass(9_999);
    expect(line.lineDown()).toBe(false);
    expect(Question.all).toHaveLength(2);
    pass(1);
    expect(Question.all).toHaveLength(3);
    // No news while it is up.
    line.cameThrough();
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("wakes the listeners after a longer silence, not each time a slow line is late", () => {
    const woken = vi.fn();
    signals.addListener("online", woken);
    line.watchLine(changed);
    pass(10_000);
    Question.last.late();
    pass(3_000);
    Question.last.end(404);
    expect(woken).not.toHaveBeenCalled();
    pass(10_000);
    for (let i = 0; i < 3; i += 1) { Question.last.late(); pass(3_000); }
    Question.last.end(404);
    expect(woken).toHaveBeenCalledTimes(1);
  });

  it("is down at once without a network, and nobody is asked until there is one", () => {
    line.watchLine(changed);
    say("offline", { online: false });
    expect(line.lineDown()).toBe(true);
    pass(60_000);
    expect(Question.all).toHaveLength(0);
    say("online", { online: true });
    expect(line.lineDown()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
    expect(Question.all).toHaveLength(1);
  });

  it("is left alone behind another app, and asked at once when this one is back", () => {
    line.watchLine(changed);
    say("visibilitychange", { hidden: true });
    pass(60_000);
    expect(Question.all).toHaveLength(0);
    say("visibilitychange", { hidden: false });
    expect(Question.all).toHaveLength(1);
    // Left while it was asked: that is no silence.
    say("visibilitychange", { hidden: true });
    expect(line.lineDown()).toBe(false);
  });

  it("is left alone when nobody follows a match any more", () => {
    const first = line.watchLine(changed);
    const second = line.watchLine(vi.fn());
    first();
    pass(10_000);
    expect(Question.all).toHaveLength(1);
    second();
    pass(60_000);
    expect(Question.all).toHaveLength(1);
    expect(line.lineDown()).toBe(false);
  });

  it("is still down on the page opened from this one, and not on one opened later", () => {
    const card = line.watchLine(changed);
    pass(10_000);
    Question.last.late();
    card();
    pass(1_000);
    expect(line.lineDown()).toBe(true);
    const page = line.watchLine(changed);
    pass(0);
    expect(Question.all).toHaveLength(2);
    Question.last.late();
    expect(line.lineDown()).toBe(true);
    page();
    // By then it may well be up.
    pass(10_000);
    expect(line.lineDown()).toBe(false);
    line.watchLine(changed);
    pass(9_999);
    expect(Question.all).toHaveLength(2);
  });
});
