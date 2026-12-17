"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { auctionBoardPath, hasPlacements } from "~/lib/auction/report";
import { summarise } from "~/lib/auction/summary";
import type { AuctionData } from "~/lib/auction/types";
import { shareImage } from "~/lib/share-match";
import { squadsImageModel, type SquadsImageModel } from "./squads-share-layout";

/** The auction board's link, as people open it. */
export function auctionBoardUrl(tournamentId: string): string {
  return `${window.location.origin}${auctionBoardPath(tournamentId)}`;
}

/** Copies `text`; false when the browser has no clipboard or refuses. */
async function copyText(text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) return false;
  return navigator.clipboard.writeText(text).then(
    () => true,
    () => false,
  );
}

/** The message alone, with its link: for when the image cannot be drawn. */
async function shareMessage(text: string): Promise<void> {
  if (typeof navigator.share === "function") {
    await navigator.share({ text }).catch(() => undefined);
    return;
  }
  // Say it was copied only once it was.
  const copied = await copyText(text);
  if (copied) toast.success("Link copied");
  else toast.error("Could not share the image or copy the link");
}

/**
 * Sharing the auction's squads as one image with the board's link: the
 * share sheet on phones and tablets, a download elsewhere (`shareImage`).
 * Browsers open the share sheet only right after a tap, so `prepare` (when
 * the Share menu opens) starts the image and it is kept until the squads
 * change; if it still took too long, a toast offers to share it with one
 * more tap. Nothing to share (`ready` false) until someone has been placed
 * in a team.
 */
export function useAuctionShare(
  tournamentId: string,
  tournamentName: string,
  data: AuctionData,
) {
  const built = useRef<{ key: string; file: Promise<File> } | null>(null);
  const [busy, setBusy] = useState(false);

  const { auction, pool, results } = data;
  const model = useMemo<SquadsImageModel | null>(() => {
    if (!auction || !hasPlacements({ auction, results })) return null;
    return squadsImageModel(
      tournamentName.trim() || auction.name,
      auction.rules,
      // The squads do not depend on who is on the block.
      summarise(auction, pool, results, null),
    );
  }, [auction, pool, results, tournamentName]);

  const imageFor = useCallback((m: SquadsImageModel, url: string) => {
    // What the image shows: a new one only when that changes.
    const key = JSON.stringify([m, url]);
    if (built.current?.key !== key) {
      const file = import("./squads-share-image").then((mod) =>
        mod.auctionSquadsImageFile(m, url),
      );
      file.catch(() => {
        if (built.current?.key === key) built.current = null;
      });
      built.current = { key, file };
    }
    return built.current.file;
  }, []);

  const prepare = useCallback(() => {
    if (!model) return;
    imageFor(model, auctionBoardUrl(tournamentId)).catch(() => undefined);
  }, [model, imageFor, tournamentId]);

  const share = useCallback(async () => {
    if (!model) return;
    const url = auctionBoardUrl(tournamentId);
    // The link goes in the text: a separate url makes some apps send it
    // alone, without the image.
    const text = `${model.name}: auction squads\n${url}`;
    setBusy(true);
    try {
      let file: File;
      try {
        file = await imageFor(model, url);
      } catch (err) {
        console.error("Share: could not draw the squads image", err);
        await shareMessage(text);
        return;
      }
      const outcome = await shareImage(file, text);
      if (outcome === "expired") {
        toast("The image is ready to share", {
          action: {
            label: "Share",
            onClick: () => void shareImage(file, text),
          },
        });
      } else if (outcome === "downloaded") {
        toast.success("Squads image downloaded");
      }
    } finally {
      setBusy(false);
    }
  }, [model, imageFor, tournamentId]);

  return { prepare, share, busy, ready: model !== null };
}
