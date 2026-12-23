import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { followApp } from "../../../mobile/src/bridge/app-focus";

/** What the phone calls when the app goes and comes. */
let tell: (state: string) => void = () => undefined;
const listen = (heard: (state: string) => void) => {
  tell = heard;
  return { remove: () => undefined };
};

afterEach(() => focusManager.setFocused(undefined));

describe("a page of the phone app that was read a while ago", () => {
  it("is read again when the app comes back, and not when it goes", async () => {
    followApp(listen);
    const read = vi.fn(async () => "page");
    const client = new QueryClient();
    client.mount();
    const stop = new QueryObserver(client, { queryKey: ["page"], queryFn: read }).subscribe(() => undefined);
    const settled = () => vi.waitFor(() => expect(client.isFetching()).toBe(0));
    await settled();
    expect(read).toHaveBeenCalledTimes(1);

    // An iPhone says "inactive" on the way out, and on the way in.
    tell("inactive");
    tell("background");
    await settled();
    expect(read).toHaveBeenCalledTimes(1);

    tell("inactive");
    tell("active");
    await settled();
    expect(read).toHaveBeenCalledTimes(2);

    // The app switcher pulled up and let go again.
    tell("inactive");
    tell("active");
    await settled();
    expect(read).toHaveBeenCalledTimes(2);

    stop();
    client.unmount();
  });
});
