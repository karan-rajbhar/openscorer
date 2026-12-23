import { beforeEach, describe, expect, it, vi } from "vitest";
import { once, useUnderWay } from "../../../mobile/src/data/under-way";

const underWay = (page: string) => useUnderWay.getState()[page];

/** A server on a weak signal: it answers, or does not, when the test says so. */
function weakSignal() {
  let answer!: (words: string) => void;
  let lose!: (err: Error) => void;
  const ask = vi.fn(
    () => new Promise<string>((ok, no) => { answer = ok; lose = no; }),
  );
  return { ask, answer: (words: string) => answer(words), lose: () => lose(new Error("Network request failed")) };
}

beforeEach(() => useUnderWay.setState({}, true));

describe("what a page is sending", () => {
  it("is sent once, however often it is tapped", async () => {
    const { ask, answer } = weakSignal();
    // The second tap comes before anything is drawn.
    const taps = [once("cup", "matches", ask), once("cup", "matches", ask)];
    expect(await taps[1]).toBeUndefined();
    answer("made");
    expect(await taps[0]).toBe("made");
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("is known to a sheet that was closed and opened again", async () => {
    const { ask, answer } = weakSignal();
    const sent = once("cup", "matches", ask);
    expect(underWay("cup")).toBe("matches");
    expect(await once("cup", "round", ask)).toBeUndefined();
    expect(underWay("cup")).toBe("matches");
    answer("made");
    await sent;
    expect(underWay("cup")).toBeUndefined();
  });

  it("can be sent again after a lost answer", async () => {
    const { ask, answer, lose } = weakSignal();
    const first = once("cup", "matches", ask);
    lose();
    await expect(first).rejects.toThrow("Network request failed");
    expect(underWay("cup")).toBeUndefined();
    const second = once("cup", "matches", ask);
    answer("made");
    expect(await second).toBe("made");
  });

  it("does not hold up another page", async () => {
    const [here, there] = [weakSignal(), weakSignal()];
    const slow = once("cup", "matches", here.ask);
    const quick = once("club", "season", there.ask);
    there.answer("added");
    expect(await quick).toBe("added");
    expect(underWay("cup")).toBe("matches");
    here.answer("made");
    await slow;
  });
});
