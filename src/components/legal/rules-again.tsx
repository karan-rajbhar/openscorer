"use client";

import { keep } from "~/lib/legal/accepted";
import { useRulesAgain } from "~/lib/legal/accepting";
import { RulesCard } from "./rules-card";

/** The rules in short, once in three months. On Home alone, where nobody is in the middle of a match or an auction. */
export function RulesAgain({ uid }: { uid: string }) {
  return useRulesAgain(uid) ? (
    <RulesCard onOk={() => keep({ since: Date.now() })} />
  ) : null;
}
