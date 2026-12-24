import { describe, expect, it } from "vitest";
import { typedEmail } from "./typed-email";

describe("an email address as it was typed or pasted", () => {
  it("is read without what a mail app or a chat puts around it", () => {
    for (const text of [
      "asha@example.com",
      " Asha@Example.com ",
      "asha@example.com,",
      "asha@example.com.",
      "<asha@example.com>",
      "Asha Rao <asha@example.com>;",
      '"Rao, Asha" <asha@example.com>, ',
      "(asha@example.com)",
      "mailto:asha@example.com",
    ]) {
      expect(typedEmail(text), text).toBe("asha@example.com");
    }
    expect(typedEmail("a.rao+bids@mail.example.co.in")).toBe(
      "a.rao+bids@mail.example.co.in",
    );
  });

  it("is none where it is not whole, or more than one", () => {
    for (const text of [
      "",
      "asha",
      "@example.com",
      "asha@",
      "asha@example",
      "asha@example.c",
      "asha@example.com, bala@example.com",
      "asha@example.com bala@example.com",
      "as ha@example.com",
      "<>",
      `${"a".repeat(500)}@example.com`,
    ]) {
      expect(typedEmail(text), text).toBeNull();
    }
    // Whatever an action is sent.
    expect(typedEmail(null as unknown as string)).toBeNull();
  });
});
