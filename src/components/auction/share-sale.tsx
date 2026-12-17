"use client";

import { Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ds/button";
import type { AuctionDoc, LiveLast, PoolPlayer } from "~/lib/auction/types";
import { shareImage, shareMatch } from "~/lib/share-match";
import { saleImageModel, saleShareText } from "./sale-share-layout";
import { auctionBoardUrl } from "./use-auction-share";

/**
 * Shares the last sale as a picture with the board's link: the share
 * sheet on a phone (to the league's group), a download elsewhere. Nothing
 * for a player who went unsold.
 */
export function ShareSale({
  tournamentId,
  auction,
  last,
  player,
}: {
  tournamentId: string;
  auction: Pick<AuctionDoc, "name" | "rules" | "teams">;
  last: LiveLast | null;
  /** The pool's card for the player, for their role and category. */
  player: Pick<PoolPlayer, "role" | "category_id"> | null;
}) {
  const [busy, setBusy] = useState(false);
  const model = saleImageModel(auction, last, player);
  if (!model) return null;

  const share = async () => {
    const url = auctionBoardUrl(tournamentId);
    const text = saleShareText(model, url);
    setBusy(true);
    try {
      let file: File;
      try {
        file = await import("./sale-share-image").then((mod) =>
          mod.saleImageFile(model, url),
        );
      } catch (err) {
        console.error("Share: could not draw the sale", err);
        await shareMatch(url, `${model.player} sold to ${model.team}`);
        return;
      }
      const outcome = await shareImage(file, text);
      if (outcome === "expired") {
        // The browser let the moment of the tap pass: one more tap.
        toast("The picture is ready to share", {
          action: {
            label: "Share",
            onClick: () => void shareImage(file, text),
          },
        });
      } else if (outcome === "downloaded") {
        toast.success("Picture downloaded");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      loading={busy}
      onClick={() => void share()}
      aria-label={`Share the sale of ${model.player}`}
    >
      <Share2 className="h-4 w-4" aria-hidden="true" />
      Share
    </Button>
  );
}
