"use client";

import { useEffect, useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandMark, BrandWordmark } from "~/components/brand";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { GoogleMark } from "~/components/google-mark";
import { InviteShare } from "~/components/invite-share";
import { ByContinuing } from "~/components/legal/with-links";
import { useAuth } from "~/lib/auth";
import type { NamedPlayer, OpenedLink } from "~/lib/claims/types";
import { linkText, runsToo } from "~/lib/claims/words";
import { FindMyself } from "./find-myself";
import { MyClaimStands, useOnToOwnPage } from "./is-this-you";
import { MyClaims } from "./my-claims";
import { Fault, ThatsMe, WhoItIs, youSaid } from "./pieces";
import { doing, takeLink, useDoing, useMyClaims } from "./under-way";

/**
 * A player's own link (`/join/<token>`): who it is, one button to be them,
 * and what came of it.
 */
export function JoinView({
  token,
  url,
  opened,
  error,
  viewer,
}: {
  token: string;
  /** The link itself, for the one who made it to send. */
  url: string;
  opened: OpenedLink | null;
  /** Why it could not be read. */
  error: string | null;
  /** Whom the server read it for; null: nobody signed in. */
  viewer: string | null;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [reading, startReading] = useTransition();
  const uid = user?.id ?? null;
  // Signed in just now: it may be their own to send, or taken by them before.
  useEffect(() => {
    if (uid && uid !== viewer) startReading(() => router.refresh());
  }, [uid, viewer, router]);

  if (!opened) {
    return (
      <Screen title="Could not open the link">
        <p className="text-center text-sm text-muted-foreground">{error}</p>
        <Button
          className="w-full"
          loading={reading}
          onClick={() => startReading(() => router.refresh())}
        >
          Try again
        </Button>
      </Screen>
    );
  }
  const { state, player, from } = opened;
  if (state === "own" && player) return <Own player={player} url={url} />;
  if (uid && player && (state === "open" || state === "yours")) {
    return (
      <SignedIn
        uid={uid}
        name={user?.user_metadata?.full_name as string | undefined}
        token={token}
        player={player}
        from={from}
        taken={state === "yours"}
        reading={reading}
      />
    );
  }
  if (state === "open" && player) {
    return (
      <Screen title="Is this you?" from={from}>
        <WhoItIs player={player} />
        <ThatsMe player={player}>
          <SignInHere />
        </ThatsMe>
      </Screen>
    );
  }
  // Until the server knows who signed in, it cannot say that it was not them.
  return <NoLonger used={state === "used"} uid={viewer} />;
}

function Screen({
  title,
  from,
  below,
  children,
}: {
  title: string;
  /** Who sent the link. */
  from?: string | null;
  /** Under the card. */
  below?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[65vh] w-full max-w-sm flex-col justify-center gap-6 py-4 sm:py-8">
      <div className="space-y-2 text-center">
        {/* Phones have no header: the brand opens the page. */}
        <Link
          href="/"
          aria-label="OpenScorer home"
          className="mb-4 inline-flex min-h-11 items-center gap-2 md:hidden"
        >
          <BrandMark className="h-10 w-10" />
          <BrandWordmark />
        </Link>
        <h1 className="text-balance text-2xl font-semibold tracking-tight text-foreground wrap-anywhere">
          {title}
        </h1>
        {from && (
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {from} sent you this
          </p>
        )}
      </div>
      <Card className="space-y-4 p-5">{children}</Card>
      {below}
    </div>
  );
}

/** Signs in and comes back to this address: on a phone the page leaves for Google. */
function SignInHere() {
  const { signInWithGoogle, redirectError, signingIn } = useAuth();
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const signIn = async () => {
    setOpening(true);
    setFailed(null);
    const { error } = await signInWithGoogle();
    if (!error) return;
    setFailed(error.message);
    setOpening(false);
  };
  const error = failed ?? redirectError?.message;
  const busy = opening || signingIn;
  return (
    <>
      {error && <Fault>{error}</Fault>}
      <Button
        variant="outline"
        className="w-full"
        loading={busy}
        onClick={() => void signIn()}
      >
        {!busy && <GoogleMark className="size-5!" />}
        {signingIn ? "Signing you in" : "Continue with Google"}
      </Button>
      <ByContinuing />
    </>
  );
}

function SignedIn({
  uid,
  name,
  token,
  player,
  from,
  taken,
  reading,
}: {
  uid: string;
  name?: string;
  token: string;
  player: NamedPlayer;
  from: string | null;
  /** They said so before: what became of it is asked at once. */
  taken: boolean;
  /** Whether it is theirs to take is being looked up. */
  reading: boolean;
}) {
  const [said, setSaid] = useState(taken);
  // A no from before does not count: the link may be there to put it right.
  const claim = useMyClaims(uid, false, player.id).find(
    (c) => said || c.state !== "refused",
  );
  const { busy, error } = useDoing(doing.say(uid, player.id));
  const onToOwnPage = useOnToOwnPage();
  useEffect(() => {
    if (taken) void takeLink(uid, player.id, token);
  }, [taken, uid, player.id, token]);
  const take = async () => {
    const answer = await takeLink(uid, player.id, token);
    if (answer) setSaid(true);
    return answer;
  };

  if (claim) {
    return (
      <Screen title={youSaid(claim)}>
        <WhoItIs player={player} />
        <MyClaimStands uid={uid} claim={claim} />
      </Screen>
    );
  }
  return (
    <Screen title="Is this you?" from={from}>
      <WhoItIs player={player} />
      <ThatsMe player={player} error={error}>
        <Button
          className="w-full"
          loading={busy || reading}
          onClick={() => void onToOwnPage(uid, take(), "replace")}
        >
          That&apos;s me
        </Button>
        {name && (
          <p className="text-center text-xs text-muted-foreground wrap-anywhere">
            Signed in as {name}
          </p>
        )}
      </ThatsMe>
    </Screen>
  );
}

/** For the one who made it: to send on, not to take. */
function Own({ player, url }: { player: NamedPlayer; url: string }) {
  const id = useId();
  const along = runsToo(player, "Whoever opens it");
  return (
    <Screen title={`Send this to ${player.name}`}>
      <WhoItIs player={player} />
      {along && <p className="text-sm text-foreground">{along}</p>}
      <InviteShare
        id={id}
        label="Message"
        text={linkText(player, url)}
        hint={`Works once. Whoever opens it and signs in is ${player.name}.`}
      />
    </Screen>
  );
}

/** Used already, or out of date: what to do instead. */
function NoLonger({ used, uid }: { used: boolean; uid: string | null }) {
  const ask = "ask whoever sent it for a new one";
  return (
    <Screen
      title={used ? "This link has been used" : "This link no longer works"}
      below={
        uid && (
          <>
            <MyClaims uid={uid} />
            <FindMyself uid={uid} noMatches={false} offered />
          </>
        )
      }
    >
      <p className="text-center text-sm text-muted-foreground">
        {used && uid && `It works once, and somebody else signed in with it. If you are the player, ${ask}.`}
        {used && !uid && `It works once. If that was you, sign in. If not, ${ask}.`}
        {!used && `If you are the player, ${ask}${uid ? "" : ", or sign in and look for your matches"}.`}
      </p>
      {/* On another device of theirs, or to look for their matches. */}
      {!uid && <SignInHere />}
      <Button asChild variant="ghost" className="w-full">
        <Link href={uid ? "/dashboard" : "/"}>Go to Home</Link>
      </Button>
    </Screen>
  );
}
