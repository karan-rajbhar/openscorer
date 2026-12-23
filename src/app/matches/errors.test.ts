import { expect, it } from "vitest";
import { ERROR_MESSAGES } from "./errors";

it("asks for nothing the app has no key for", () => {
  expect(Object.values(ERROR_MESSAGES).filter((m) => /reload|refresh/i.test(m))).toEqual([]);
});
