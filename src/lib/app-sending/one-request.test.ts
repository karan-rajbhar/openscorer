import { describe, expect, it } from "vitest";
import { oneRequest, requestIds } from "../../../mobile/src/data/one-request";
import { SQUAD_REQUEST_ID } from "~/lib/squad-player-id";

describe("the ids of requests", () => {
  it("stay the same for the same thing until it is made", () => {
    const ids = requestIds();
    const first = ids.of("cup Lions");
    expect(ids.of("cup Lions")).toBe(first);
    expect(ids.of("cup Tigers")).not.toBe(first);
    ids.done("cup Lions");
    // A second team of that name, made on purpose.
    expect(ids.of("cup Lions")).not.toBe(first);
  });

  it("are such as the server takes", () => {
    expect(requestIds().of("cup Lions")).toMatch(SQUAD_REQUEST_ID);
    expect(oneRequest().id).toMatch(SQUAD_REQUEST_ID);
  });
});

describe("a form that makes one thing", () => {
  it("has nothing to put right after an answer, or the same words again", () => {
    const request = oneRequest();
    expect(request.corrected("Lions")).toBe(false);
    request.lost("Lions");
    expect(request.corrected("Lions")).toBe(false);
  });

  it("puts right what an unanswered try may have made with other words", () => {
    const request = oneRequest();
    request.lost("Loins");
    expect(request.corrected("Lions")).toBe(true);
    // Which of the two arrived is not known: the one with the old words, perhaps.
    request.lost("Lions");
    expect(request.corrected("Lions")).toBe(true);
    expect(request.corrected("Loins")).toBe(true);
  });
});
