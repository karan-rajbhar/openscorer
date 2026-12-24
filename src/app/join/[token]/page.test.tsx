import { isValidElement, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { nils } from "~/components/claims/examples";
import { JoinView } from "~/components/claims/join-view";
import robots from "../../robots";

const readPlayerLink = vi.hoisted(() => vi.fn());
vi.mock("~/app/players/claims", () => ({ readPlayerLink }));
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));
vi.mock("~/lib/match-share-server", () => ({
  requestOrigin: async () => "https://site.example",
}));

import JoinPage, { metadata } from "./page";

const open = async (token: string) => {
  const page = (await JoinPage({ params: Promise.resolve({ token }) })) as ReactElement<{ children: ReactElement }>;
  const view = page.props.children;
  expect(isValidElement(view) && view.type === JoinView).toBe(true);
  return view.props;
};

describe("the page of a player's own link", () => {
  it("reads the link for whoever opens it", async () => {
    const opened = { state: "open", player: nils, from: "Ravi" };
    readPlayerLink.mockResolvedValue({ data: opened, error: null });
    expect(await open("abc")).toMatchObject({ token: "abc", url: "https://site.example/join/abc", opened, error: null, viewer: "u1" });
    expect(readPlayerLink).toHaveBeenCalledWith("abc");
  });

  it("is not indexed, tells nobody its address, and names nobody in a preview", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.referrer).toBe("strict-origin");
    expect(metadata.openGraph).toMatchObject({ title: "Your matches" });
    // A crawler kept out could still list the address, secret and all.
    const { rules } = robots();
    expect(JSON.stringify(rules)).not.toContain("/join");
  });
});
