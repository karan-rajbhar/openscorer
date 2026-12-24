"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "~/components/ds/button";
import { SectionHeader } from "~/components/ds/list";
import { useAuth } from "~/lib/auth";
import type { NamedPlayer, NamedTeam } from "~/lib/claims/types";
import { addMeLine, addMeText, NOT_IN_IT } from "~/lib/claims/words";
import { signInHref } from "~/lib/sign-in";
import { setUrlParam } from "~/lib/url-state";
import { IsThisYouDialog } from "./is-this-you";
import { QuietCard, WhichIsIt } from "./pieces";
import { send } from "./send-link";
import { isOpen, useMyClaims } from "./under-way";

const QUESTION = "Which one are you?";

const putAway = () => setUrlParam("me", "", "");

/** Whose name is not there: how they get into the squad with the account they have. */
function NotInIt({ team }: { team: NamedTeam }) {
  const { user } = useAuth();
  const name = user?.user_metadata?.full_name ?? user?.email ?? "";
  return (
    <QuietCard
      title="Not in the squad yet?"
      note={
        user
          ? addMeLine(team, name)
          : `Sign in, and whoever runs ${team.name} can add you.`
      }
    >
      {user ? (
        <Button
          variant="soft"
          onClick={() =>
            void send(addMeText(team, name, window.location.origin))
          }
        >
          Ask them
        </Button>
      ) : (
        <Button asChild variant="soft">
          <Link
            href={signInHref(`/teams/${team.id}?tab=squad&me=${NOT_IN_IT}`)}
          >
            Sign in
          </Link>
        </Button>
      )}
      <Button variant="ghost" onClick={putAway}>
        Not now
      </Button>
    </QuietCard>
  );
}

/**
 * On a team's squad, for who comes by the link in its group: its players
 * without an account, to tap one's own name. Signed out that leads through
 * signing in, and back to the same name.
 */
export function WhichOne({
  team,
  players,
  inSquad,
}: {
  team: NamedTeam;
  players: NamedPlayer[];
  /** Whether they are in it already, with their account. */
  inSquad: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  // "1", or whom they tapped before they signed in. By the address as it is
  // now: another tab and back shows this anew, and what was closed stays so.
  const me = useSearchParams().get("me");
  const mine = useMyClaims(user?.id);
  const [picked, setPicked] = useState<string | null>(null);
  if (!me) return null;
  const player = players.find((p) => p.id === (picked ?? me));
  const theirs = new Set(
    mine.filter((c) => c.state === "done").map((c) => c.player.id),
  );
  const asked = new Set(mine.filter(isOpen).map((c) => c.player.id));
  const left = players.filter((p) => !theirs.has(p.id));
  // Of these players one is theirs, or will be.
  const isIn =
    inSquad || players.some((p) => theirs.has(p.id) || asked.has(p.id));
  return (
    <>
      {left.length > 0 && me !== NOT_IN_IT ? (
        <section aria-label={QUESTION} className="space-y-3">
          <SectionHeader title={QUESTION} as="h3" />
          <WhichIsIt
            label={QUESTION}
            // They are all of this team: the figures tell them apart.
            players={left.map((p) => ({ ...p, teams: [], moreTeams: 0 }))}
            asked={asked}
            onPick={({ id }) =>
              user
                ? setPicked(id)
                : router.push(
                    signInHref(`/teams/${team.id}?tab=squad&me=${id}`),
                  )
            }
          />
          <Button
            variant="ghost"
            onClick={() => (isIn ? putAway() : setUrlParam("me", NOT_IN_IT))}
          >
            None of these
          </Button>
        </section>
      ) : (
        !isIn && <NotInIt team={team} />
      )}
      {user && player && (
        <IsThisYouDialog
          uid={user.id}
          player={player}
          onClose={() => {
            setPicked(null);
            if (me !== "1") setUrlParam("me", "1");
          }}
        />
      )}
    </>
  );
}
