"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getTotalPendingCount } from "~/lib/offline-queue";
import { initInstallPrompt } from "~/lib/pwa/install-prompt";
import { setUpdateOffer } from "~/lib/pwa/update-offer";
import {
  cacheCurrentPage,
  isStaleBuild,
  isUnknownServerAction,
  reloadOnceFor,
  removeServiceWorkers,
  serverBuildId,
  serviceWorkerUrl,
  shouldPromptUpdate,
  shouldRegisterServiceWorker,
} from "~/lib/pwa/service-worker";

const PENDING_RECHECK_MS = 15_000;
/** At most one build check a minute when the app comes back to the front. */
const BUILD_CHECK_MS = 60_000;

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function registrationEnv() {
  return {
    nodeEnv: process.env.NODE_ENV,
    disabledFlag: process.env.NEXT_PUBLIC_SW_DISABLED,
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    supported: "serviceWorker" in navigator,
  };
}

function whenIdle(fn: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout: 5000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(fn, 1500);
  return () => window.clearTimeout(id);
}

/**
 * Registers `public/sw.js` in production (https, not localhost), offers a
 * quiet "Reload" when a new version is waiting (`UpdateStrip`), and otherwise removes any
 * worker on this origin (dev, `NEXT_PUBLIC_SW_DISABLED=true`).
 */
export function ServiceWorkerRegistrar() {
  const pathname = usePathname();

  useEffect(() => {
    initInstallPrompt();
    const env = registrationEnv();
    if (!env.supported) return;
    if (!shouldRegisterServiceWorker(env)) {
      // Dev / kill switch: make sure nothing stale controls this origin.
      void removeServiceWorkers();
      return;
    }

    let cancelled = false;
    let reloading = false;
    let recheck: number | undefined;
    const sw = navigator.serviceWorker;

    const offerUpdate = (reg: ServiceWorkerRegistration) => {
      window.clearTimeout(recheck);
      if (cancelled || !reg.waiting || !sw.controller) return;
      const ready = shouldPromptUpdate({
        hasWaitingWorker: true,
        pendingCount: getTotalPendingCount(),
      });
      if (!ready) {
        // Queued scoring actions first; ask again once they have synced.
        recheck = window.setTimeout(() => offerUpdate(reg), PENDING_RECHECK_MS);
        return;
      }
      // A strip at the top of the page, not a toast (N12).
      setUpdateOffer({
        reload: () => {
          // A ball may have been queued since the offer appeared.
          if (getTotalPendingCount() > 0 || !reg.waiting) {
            setUpdateOffer({
              reload: () => undefined,
              note: "The new version loads once your offline balls have synced.",
            });
            offerUpdate(reg);
            return;
          }
          reloading = true;
          reg.waiting.postMessage({ type: "SKIP_WAITING" });
        },
      });
    };

    const onControllerChange = () => {
      if (reloading) window.location.reload();
    };
    sw.addEventListener("controllerchange", onControllerChange);

    sw.register(serviceWorkerUrl(process.env.NEXT_PUBLIC_BUILD_ID), {
      scope: "/",
      updateViaCache: "none",
    })
      .then((reg) => {
        if (cancelled) return;
        offerUpdate(reg);
        // First install: once active, keep what this page already loaded.
        void sw.ready.then(() => {
          if (!cancelled) whenIdle(() => void cacheCurrentPage());
        });
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          installing?.addEventListener("statechange", () => {
            if (installing.state === "installed") offerUpdate(reg);
          });
        });
      })
      .catch((err: unknown) => {
        console.warn("Service worker registration failed:", err);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(recheck);
      sw.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  // A page from an older build (the installed app kept open across a
  // deploy, then brought back) reloads itself: its server actions are gone
  // from the server, so its screens would not load until the app was closed.
  // Checked when the page opens, when it comes back to the front, and when
  // a server action turns out unknown; never while scoring actions are
  // queued on the device (they wait, and then it reloads).
  useEffect(() => {
    if (!shouldRegisterServiceWorker(registrationEnv())) return;
    const page = process.env.NEXT_PUBLIC_BUILD_ID;
    let cancelled = false;
    let last = 0;
    let waiting: number | undefined;

    const reloadWhenIdle = (server: string) => {
      window.clearTimeout(waiting);
      if (cancelled) return;
      if (getTotalPendingCount() > 0) {
        waiting = window.setTimeout(
          () => reloadWhenIdle(server),
          PENDING_RECHECK_MS,
        );
        return;
      }
      reloadOnceFor(server, sessionStore(), () => window.location.reload());
    };
    const check = async (force: boolean) => {
      const now = Date.now();
      if (!force && now - last < BUILD_CHECK_MS) return;
      last = now;
      const server = await serverBuildId();
      if (!cancelled && server && isStaleBuild(page, server)) {
        reloadWhenIdle(server);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check(false);
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void check(true);
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      if (isUnknownServerAction(e.reason)) void check(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("unhandledrejection", onRejection);
    const stopIdle = whenIdle(() => void check(true));
    return () => {
      cancelled = true;
      window.clearTimeout(waiting);
      stopIdle();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  // Keep each page (scoring pages are cached for offline use by the worker)
  // and the assets it loaded before the worker took control.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (!shouldRegisterServiceWorker(registrationEnv())) return;
    return whenIdle(() => void cacheCurrentPage());
  }, [pathname]);

  return null;
}
