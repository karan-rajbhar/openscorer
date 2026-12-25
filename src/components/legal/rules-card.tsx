"use client";

import Link from "next/link";
import { QuietCard } from "~/components/claims/pieces";
import { Button } from "~/components/ds/button";
import { RULES } from "~/lib/legal/words";

/** The rules in short, as they look on Home. */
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
