"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { ListCard, SectionHeader } from "~/components/ds/list";
import { ConfirmDialog } from "~/components/ui/confirm-dialog";
import { noteRunsTeam } from "~/lib/claims/on-device";
import type { ClaimToAnswer } from "~/lib/claims/types";
import { answerPath, becomesTheirs, isItThem } from "~/lib/claims/words";
import { signInHref } from "~/lib/sign-in";
import { AnswerRow, Fault, QuietCard } from "./pieces";
import {
  answeredBefore,
  doing,
  giveAnswer,
  goOnWithAnswers,
  moveTheirs,
  questionOf,
  useAnswered,
  useClaimsToAnswer,
  useDoing,
  type Answered,
} from "./under-way";

const TITLE = "Waiting for your answer";
/** At once: a link to the whole team can bring ten, and there is more below. */
const AT_ONCE = 3;

/** For who comes by a reminder and is not signed in: only who runs the team sees the question. */
export function SignInToAnswer({ teamId }: { teamId: string }) {
  return (
    <QuietCard title="Somebody waits for your yes">
      <Button asChild variant="soft">
        <Link href={signInHref(answerPath({ id: teamId }))}>Sign in</Link>
      </Button>
    </QuietCard>
  );
}

/** Those who say they are a player of a team this account runs. */
export function WaitingAnswers({
  uid,
  teamId = null,
  enabled = true,
}: {
  uid: string;
  /** Its squad's page; left out on Home, for all their teams. */
  teamId?: string | null;
  /** Whether to ask at all: a read is paid for. */
  enabled?: boolean;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    // From now on Home asks too.
    noteRunsTeam(uid);
    goOnWithAnswers(uid, () => router.refresh());
  }, [uid, enabled, router]);
  const { data = [], isError, refetch } = useClaimsToAnswer(uid, teamId, enabled);
  const answered = useAnswered(uid);
  // Said when it was answered, and not again on the next page.
  const [before] = useState(() => answeredBefore(uid));
  const [all, setAll] = useState(false);
  const isHere = ({ teams }: ClaimToAnswer) =>
    !teamId || teams.some((t) => t.id === teamId);
  const claims = [
    ...data,
    ...answered
      .map((a) => a.claim)
      .filter((c) => isHere(c) && !data.some((d) => d.id === c.id)),
  ].filter((c) => !before.has(questionOf(c)));

  if (claims.length === 0) {
    // On Home it is one of many things; here somebody may be sent for it.
    return isError && teamId ? (
      <Card className="space-y-3 p-4">
        <Fault>Could not load who waits for your answer</Fault>
        <Button variant="outline" onClick={() => void refetch()}>
          Try again
        </Button>
      </Card>
    ) : null;
  }
  const cameOf = (c: ClaimToAnswer) =>
    answered.find((a) => questionOf(a.claim) === questionOf(c));
  // What came of an answered one stands below, and the next takes its place.
  const open = claims.filter((c) => !cameOf(c));
  const now = all ? open : open.slice(0, AT_ONCE);
  const part = (title: string, some: ClaimToAnswer[], more = 0) =>
    some.length > 0 && (
      <section aria-label={title} className="space-y-3">
        <SectionHeader title={title} as={teamId ? "h3" : "h2"} />
        <ListCard>
          <ul className="divide-y divide-border">
            {some.map((claim) => (
              <Question
                key={questionOf(claim)}
                uid={uid}
                claim={claim}
                answered={cameOf(claim)}
                as={teamId ? "h4" : "h3"}
              />
            ))}
          </ul>
        </ListCard>
        {more > 0 && (
          <Button variant="ghost" onClick={() => setAll(true)}>
            Show {more} more
          </Button>
        )}
      </section>
    );
  return (
    <>
      {part(TITLE, now, open.length - now.length)}
      {part("Answered", claims.filter(cameOf))}
    </>
  );
}

function Question({
  uid,
  claim,
  answered,
  as,
}: {
  uid: string;
  claim: ClaimToAnswer;
  answered?: Answered;
  as: "h3" | "h4";
}) {
  const router = useRouter();
  const answer = useDoing(doing.answer(uid, claim.id));
  const move = useDoing(doing.move(uid, claim.id));
  const [asking, setAsking] = useState<"yes" | "no" | null>(null);
  const after = async (state: Promise<string | null>) => {
    // The squad and the scorecards have the real one now.
    if ((await state) === "done") router.refresh();
  };
  return (
    <>
      <AnswerRow
        claim={claim}
        as={as}
        answered={answered}
        busy={answer.busy}
        error={answered ? move.error : answer.error}
        onYes={() => setAsking("yes")}
        onNo={() => setAsking("no")}
        onGoOn={() => void after(moveTheirs(uid, claim))}
      />
      {/* Neither can be taken back. */}
      {asking && (
        <ConfirmDialog
          open
          onOpenChange={() => setAsking(null)}
          title={isItThem(claim.who.name, claim.player)}
          description={
            asking === "yes"
              ? becomesTheirs(claim.player, claim.who.name)
              : `${claim.who.name} is told that ${claim.player.name} is someone else, and cannot ask again.`
          }
          confirmLabel={asking === "yes" ? "Yes, it is" : "No, someone else"}
          cancelLabel="Not now"
          onConfirm={() => {
            setAsking(null);
            void after(giveAnswer(uid, claim, asking === "yes"));
          }}
        />
      )}
    </>
  );
}
