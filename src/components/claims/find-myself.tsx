"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { findMyself } from "~/app/players/claims";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { SectionHeader } from "~/components/ds/list";
import { isNewAccount, isPutAway, putAway } from "~/lib/claims/on-device";
import type { NamedPlayer } from "~/lib/claims/types";
import { IsThisYouDialog } from "./is-this-you";
import { Busy, Fault, QuietCard, WhichIsIt } from "./pieces";
import { dataOf, isOpen, useMyClaims } from "./under-way";

const noSubscribe = () => () => {};
const QUESTION = "Is one of these you?";

/**
 * The players without an account who are called like this one. Looked for by
 * itself only for a new account; whoever has no matches is offered it, and
 * on their own page anybody can ask. Every look costs reads.
 */
export function FindMyself({
  uid,
  noMatches,
  offered = false,
}: {
  uid: string;
  /** Nothing they played is here. */
  noMatches: boolean;
  /** To whoever has matches too: on their own page. */
  offered?: boolean;
}) {
  const [opened, setOpened] = useState(false);
  const [closed, setClosed] = useState(false);
  // What the device remembers is not known while the server renders.
  const away =
    useSyncExternalStore(noSubscribe, () => isPutAway(uid), () => true) ||
    closed;
  const isNew = useSyncExternalStore(noSubscribe, () => isNewAccount(uid), () => false);
  const [picked, setPicked] = useState<NamedPlayer | null>(null);
  const looks = opened || (isNew && !away);
  const { data = [], isFetching, error, refetch } = useQuery({
    queryKey: ["find-myself", uid],
    enabled: looks,
    queryFn: async () => {
      const players = await dataOf(findMyself());
      if (players.length === 0 && !opened) putAway(uid, 1);
      return players;
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
    networkMode: "always",
  });
  const mine = useMyClaims(uid, opened);
  const asked = new Set(mine.filter(isOpen).map((c) => c.player.id));
  const over = new Set(mine.filter((c) => !isOpen(c)).map((c) => c.player.id));
  const found = data.filter(
    // Unasked, only those they have said nothing about.
    (p) => !over.has(p.id) && (opened || !asked.has(p.id)),
  );
  // One of them is theirs by now (`MyClaims` says so): that is no "nobody".
  const foundOne = data.some((p) =>
    mine.some((c) => c.state === "done" && c.player.id === p.id),
  );
  const close = () => {
    putAway(uid);
    setClosed(true);
    setOpened(false);
  };

  let shown: React.ReactNode = null;
  if (looks && found.length > 0) {
    shown = (
      <section aria-label={QUESTION} className="space-y-3">
        <SectionHeader title={QUESTION} />
        <WhichIsIt
          label={QUESTION}
          players={found}
          asked={asked}
          onPick={setPicked}
        />
        <Button variant="ghost" onClick={close}>
          None of these
        </Button>
      </section>
    );
  } else if (opened && (isFetching || error || !foundOne)) {
    shown = (
      <NotFound
        looking={isFetching}
        error={error?.message}
        onRetry={() => void refetch()}
        onClose={close}
      />
    );
  } else if (noMatches && !away && !foundOne) {
    shown = (
      <QuietCard
        title="Played before you signed in?"
        note="Your matches may be here under your name."
      >
        <Button variant="soft" onClick={() => setOpened(true)}>
          Find my matches
        </Button>
        <Button variant="ghost" onClick={close}>
          No
        </Button>
      </QuietCard>
    );
  } else if (offered) {
    shown = (
      <Button
        variant="ghost"
        className="h-auto min-h-11 whitespace-normal text-muted-foreground"
        onClick={() => {
          setOpened(true);
          // Who was found before is theirs: is there anybody else?
          if (foundOne) void refetch();
        }}
      >
        Matches missing? Find them
      </Button>
    );
  }
  return (
    <>
      {shown}
      {/* Outside the list, which goes once its last one has been asked for.
          On their own page it would stay over what has just become theirs. */}
      {picked && !over.has(picked.id) && (
        <IsThisYouDialog
          uid={uid}
          player={picked}
          onClose={() => setPicked(null)}
        />
      )}
    </>
  );
}

/** Still looking, no answer, or nobody: then where to look oneself. */
function NotFound({
  looking,
  error,
  onRetry,
  onClose,
}: {
  looking: boolean;
  error?: string;
  onRetry: () => void;
  onClose: () => void;
}) {
  if (looking) {
    return (
      <Card className="p-4">
        <Busy>Looking for you</Busy>
      </Card>
    );
  }
  if (error) {
    return (
      <Card className="space-y-3 p-4">
        <Fault>{error}</Fault>
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </Card>
    );
  }
  return (
    <QuietCard
      title="Nobody found by your name"
      note="Look up your team or a match you played in, and tap your name there."
    >
      <Button asChild variant="soft">
        <Link href="/search">Search</Link>
      </Button>
      <Button variant="ghost" onClick={onClose}>
        Close
      </Button>
    </QuietCard>
  );
}
