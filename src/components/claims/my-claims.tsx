"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { rememberedClaims } from "~/lib/claims/on-device";
import { MyClaimStands } from "./is-this-you";
import { ClaimCard } from "./pieces";
import { isOpen, useMyClaims } from "./under-way";

/**
 * Whom this account said they are: while it is open who has to say yes, and
 * once it is over how it ended, said once. Nothing, and no read, for anybody
 * else.
 */
export function MyClaims({
  uid,
  onOwnPage = false,
}: {
  uid: string;
  onOwnPage?: boolean;
}) {
  const router = useRouter();
  const mine = useMyClaims(uid);
  const [since] = useState(() => Date.now());
  const wereOpen = useRef(new Set<string>());
  useEffect(() => {
    // Their figures here are from before the yes.
    const came = mine.some((c) => c.state === "done" && wereOpen.current.has(c.id));
    wereOpen.current = new Set(mine.filter(isOpen).map((c) => c.id));
    if (came && onOwnPage) router.refresh();
  }, [mine, onOwnPage, router]);
  // Told while this page is open is still told on it, not on the next.
  const toTell = (id: string) =>
    rememberedClaims(uid).some((k) => k.id === id && (k.told ?? since) >= since);
  return mine
    .filter((c) => isOpen(c) || toTell(c.id))
    .map((claim) => (
      <ClaimCard key={claim.id} claim={claim}>
        <MyClaimStands uid={uid} claim={claim} onOwnPage={onOwnPage} />
      </ClaimCard>
    ));
}
