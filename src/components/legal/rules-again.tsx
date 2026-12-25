"use client";

import Link from "next/link";
import { QuietCard } from "~/components/claims/pieces";
import { Button } from "~/components/ds/button";
import { keep } from "~/lib/legal/accepted";
import { useRulesAgain } from "~/lib/legal/accepting";
import { RULES } from "~/lib/legal/words";

/** How it looks (`/design`). */
export function RulesCard({ onOk }: { onOk: () => void }) {
  return (
    <QuietCard title={RULES.title} note={RULES.note}>
      <Button asChild variant="soft">
        <Link href="/terms">{RULES.read}</Link>
      </Button>
      <Button variant="ghost" onClick={onOk}>
        {RULES.ok}
      </Button>
    </QuietCard>
  );
}

/** The rules in short, once in three months. On Home alone, where nobody is in the middle of a match or an auction. */
export function RulesAgain({ uid }: { uid: string }) {
  return useRulesAgain(uid) ? (
    <RulesCard onOk={() => keep({ since: Date.now() })} />
  ) : null;
}
