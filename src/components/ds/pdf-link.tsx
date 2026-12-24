"use client";

import type { ComponentProps } from "react";
import { toast } from "sonner";

/**
 * A link that saves a report as a PDF. The browser follows it by itself, but
 * shows nothing until the server has drawn the file, and that may have to
 * wake up first: so the tap is answered at once. One toast, however often it
 * is tapped.
 */
export function PdfLink({
  onClick,
  ...props
}: Omit<ComponentProps<"a">, "download">) {
  return (
    <a
      {...props}
      download
      onClick={(event) => {
        // A menu closes on its own click.
        onClick?.(event);
        toast("Making the PDF", {
          id: "making-the-pdf",
          description: "Your browser saves it in a moment.",
        });
      }}
    />
  );
}
