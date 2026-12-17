"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, ImageIcon, Link2 } from "lucide-react";
import { toast } from "sonner";
import { ShareMenu } from "~/components/ds/share-menu";
import { auctionReportPath } from "~/lib/auction/report";
import type { AuctionData } from "~/lib/auction/types";
import { shareMatch } from "~/lib/share-match";
import { auctionBoardUrl, useAuctionShare } from "./use-auction-share";

/**
 * What an auction has to send, behind one Share button: the link to its
 * public board, the squads as one image (the share sheet on phones, a
 * download elsewhere) and the printable report, a page that shares or
 * prints as a PDF. The image and the report wait until someone has been
 * placed in a team. The image starts when the menu opens, because browsers
 * open the share sheet only right after a tap.
 */
export function AuctionShareMenu({
  tournamentId,
  tournamentName,
  data,
  className,
}: {
  tournamentId: string;
  tournamentName: string;
  /** The auction's documents as the screen holds them. */
  data: AuctionData;
  className?: string;
}) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const image = useAuctionShare(tournamentId, tournamentName, data);

  // The share sheet where there is one (phones), else the link is copied.
  const shareLink = async () => {
    const outcome = await shareMatch(
      auctionBoardUrl(tournamentId),
      `${tournamentName} auction`,
    );
    if (outcome === "copied") {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const openReport = () => {
    try {
      const reportUrl = auctionReportPath(tournamentId);
      const isMobile = window.innerWidth < 768;
      const w = window.open(
        reportUrl,
        "_blank",
        isMobile ? undefined : "width=860,height=950",
      );
      if (!w) router.push(reportUrl);
    } catch (err) {
      console.error("Auction report error:", err);
      toast.error("Could not open the auction report");
    }
  };

  return (
    <>
      <ShareMenu
        className={className}
        done={copied}
        onOpenChange={(open) => {
          if (open) image.prepare();
        }}
        items={[
          {
            label: "Share the board link",
            icon: Link2,
            onSelect: () => void shareLink(),
          },
          {
            label: "Squads image",
            icon: ImageIcon,
            disabled: !image.ready || image.busy,
            onSelect: () => void image.share(),
          },
          {
            label: "Auction report",
            icon: FileText,
            disabled: !image.ready,
            onSelect: openReport,
          },
        ]}
      />
      <span role="status" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
    </>
  );
}
