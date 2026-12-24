"use client";

import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "~/lib/auth";
import { accept, keep } from "~/lib/legal/accepted";
import { isHome, useTermsQuestion } from "~/lib/legal/accepting";
import { AcceptTermsDialog } from "./accept-terms-dialog";

/** Asks whoever was signed in before there were terms, or before they changed. One for all pages: `asksOn` says where. */
export function AcceptTerms() {
  const uid = useAuth().user?.id ?? null;
  const path = usePathname() ?? "";
  const router = useRouter();
  const asks = useTermsQuestion(uid, path);
  return (
    <AcceptTermsDialog
      open={asks}
      onAccept={() => uid && accept(uid)}
      onClose={() => {
        keep({ away: true });
        if (!isHome(path)) router.push("/dashboard");
      }}
    />
  );
}
