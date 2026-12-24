"use client";

import { FileText, ImageIcon, Link2 } from "lucide-react";
import { useTimeZoneParam } from "~/components/ds/local-date";
import { ShareMenu } from "~/components/ds/share-menu";
import type { Match } from "~/lib/match-types";
import { useShareLink } from "./share-match-button";
import { useMatchShare } from "./use-match-share";

/**
 * What a finished match has to send, behind one Share button: its link, the
 * summary image (the share sheet on phones, a download elsewhere) and its
 * report, a PDF the server makes and the browser saves. The image starts
 * when the menu opens, because browsers open the share sheet only right
 * after a tap. The ball-by-ball data (Cricsheet) is in the ⋯ menu.
 */
export function MatchShareMenu({
  match,
  title,
  text,
  className,
}: {
  match: Match;
  title: string;
  /** Message sent with the link. */
  text?: string;
  className?: string;
}) {
  const link = useShareLink(match.id, title, text);
  const image = useMatchShare(match);
  const tz = useTimeZoneParam();

  return (
    <>
      <ShareMenu
        className={className}
        done={link.copied}
        onOpenChange={(open) => {
          if (open) image.prepare();
        }}
        items={[
          {
            label: "Share link",
            icon: Link2,
            onSelect: () => void link.share(),
          },
          {
            label: "Share image",
            icon: ImageIcon,
            disabled: image.busy,
            onSelect: () => void image.share(),
          },
          {
            label: "Match report (PDF)",
            icon: FileText,
            file: `/matches/${match.id}/report.pdf?${tz}`,
          },
        ]}
      />
      <span role="status" className="sr-only">
        {link.copied ? "Link copied" : ""}
      </span>
    </>
  );
}
