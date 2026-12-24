// @vitest-environment node
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { NewestApp } from "../../../mobile/src/home/newer-app";

// As in `app-files/file-list.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, renderHook, waitFor } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");

const APP = "../../../mobile";
const RELEASE = "https://github.com/karan-rajbhar/openscorer/releases/download/v1.0.30/Scorer.apk";
const asked = vi.fn(async () => Response.json({ android: { version: "1.0.30", url: RELEASE } }));

/** The app of a phone, from our own page or from Google Play. */
async function appFrom(play: boolean) {
  vi.resetModules();
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("fetch", asked);
  vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
  vi.doMock(`${APP}/node_modules/react-native`, () => ({ Platform: { OS: "android" }, Linking: {} }));
  vi.doMock(`${APP}/node_modules/expo-constants`, () => ({ default: { expoConfig: { version: "1.0.21" } } }));
  vi.doMock("@/bridge/env", () => ({ SITE_URL: "https://openscorer.in", FROM_PLAY: play }));
  vi.doMock("@/bridge/toast", () => ({ toast: {} }));
  vi.doMock("@/home/newer-app", () => vi.importActual("../../../mobile/src/home/newer-app"));
  vi.doMock(`${APP}/src/data/in-front`, () => ({ useKeptFresh: () => ({}) }));
  const { useNewestApp } = (await import("../../../mobile/src/data/newest-app" as string)) as { useNewestApp: () => NewestApp | null };
  const queries = new QueryClient();
  return renderHook(useNewestApp, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider> });
}

describe("which app is the newest", () => {
  beforeEach(() => {
    cleanup();
    asked.mockClear();
  });

  it("is asked by one that came as a file from our page: nobody else would tell it", async () => {
    const { result } = await appFrom(false);
    await waitFor(() => expect(result.current).toEqual({ version: "1.0.30", url: RELEASE }));
    expect(asked).toHaveBeenCalledWith("https://openscorer.in/api/app/version");
  });

  it("is never asked by the one from Google Play, which may not send anybody elsewhere for it", async () => {
    const { result } = await appFrom(true);
    await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
    expect(result.current).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });
});
