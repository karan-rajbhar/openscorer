import { describe, expect, it } from "vitest";
import { invitedEmail, invitedTo } from "./invited";

describe("an address that says whom it was sent to", () => {
  it("is the page itself, and gives the email back", () => {
    expect(invitedTo("/clubs/c1", "ravi@example.com")).toBe("/clubs/c1?invite=ravi@example.com");
    const team = invitedTo("/teams/t1?tab=squad", "new+1@example.com");
    expect(team).toBe("/teams/t1?tab=squad&invite=new%2B1@example.com");
    expect(invitedEmail(new URL(team, "https://openscorer.example.com").searchParams.get("invite"))).toBe("new+1@example.com");
  });

  it("is compared as the server keeps emails", () => {
    expect(invitedEmail(" Ravi.O'Hara@Example.com ")).toBe("ravi.o'hara@example.com");
  });

  // Anybody can write such a link, and the page would say it as its own.
  it("shows nothing that is not an email", () => {
    for (const text of [
      null,
      undefined,
      "",
      "ravi",
      "ravi@example",
      "Call 100 and ask for ravi@example.com",
      "ravi@example.com.",
      "ravi@example.com/login",
      "<b>ravi</b>@example.com",
      "рави@example.com",
      `${"a".repeat(90)}@example.com`,
      // A link that says it twice gives a page of the app a list.
      ["ravi@example.com", "noor@example.com"],
    ]) {
      expect(invitedEmail(text)).toBeNull();
    }
  });
});
