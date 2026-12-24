"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "~/components/ds/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import type { MyClaim, NamedPlayer } from "~/lib/claims/types";
import { claimLine, reminderText } from "~/lib/claims/words";
import { HowItStands, ThatsMe, WhoItIs, youSaid } from "./pieces";
import { send } from "./send-link";
import {
  doing,
  isOpen,
  moveMine,
  noteTold,
  sayItsMe,
  takeBack,
  useDoing,
  useMyClaims,
} from "./under-way";

/**
 * After "That's me": once all of it is theirs, on to their own page, unless
 * they have left in the meantime.
 */
export function useOnToOwnPage() {
  const router = useRouter();
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return async (
    uid: string,
    saying: Promise<MyClaim | null>,
    how: "push" | "replace" = "push",
  ) => {
    const claim = await saying;
    if (claim?.state !== "done") return;
    if (here.current) {
      noteTold(uid, [claim.id]);
      toast.success(claimLine(claim));
      router[how](`/players/${uid}`);
    }
    // The player of before is still on whatever was read already.
    router.refresh();
  };
}

/** How one of their own stands, with what they can do about it. */
export function MyClaimStands({
  uid,
  claim,
  onOwnPage = false,
}: {
  uid: string;
  claim: MyClaim;
  onOwnPage?: boolean;
}) {
  const router = useRouter();
  const move = useDoing(doing.move(uid, claim.id));
  const back = useDoing(doing.takeBack(uid, claim.id));
  const over = !isOpen(claim);
  const stopped = claim.state === "moving" ? move.error : null;
  useEffect(() => {
    if (over) noteTold(uid, [claim.id]);
  }, [uid, over, claim.id, claim.askedAt]);
  const goOn = async () => {
    if ((await moveMine(uid, claim.id))?.state === "done") router.refresh();
  };
  return (
    <HowItStands
      claim={claim}
      busy={back.busy}
      // Taking it back can come too late: it says so, beside how it stands now.
      error={stopped ?? back.error}
      ownPage={onOwnPage ? undefined : `/players/${uid}`}
      onRemind={() => void send(reminderText(claim, window.location.origin))}
      onTakeBack={() => void takeBack(uid, claim.id)}
      onGoOn={stopped ? () => void goOn() : undefined}
    />
  );
}

/** "Is this you?" about one player, and how it stands once they said so. */
export function IsThisYouDialog({
  uid,
  player,
  onTheirPage = false,
  onClose,
}: {
  uid: string;
  player: NamedPlayer;
  /** Their matches are right behind it. */
  onTheirPage?: boolean;
  onClose: () => void;
}) {
  const [claim] = useMyClaims(uid, false, player.id);
  const { busy, error } = useDoing(doing.say(uid, player.id));
  const onToOwnPage = useOnToOwnPage();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{claim ? youSaid(claim) : "Is this you?"}</DialogTitle>
        </DialogHeader>
        <DialogDescription asChild>
          <div>
            <WhoItIs player={player} />
          </div>
        </DialogDescription>
        {claim ? (
          <MyClaimStands uid={uid} claim={claim} />
        ) : (
          <ThatsMe player={player} error={error}>
            <DialogFooter>
              {player.matches > 0 && !onTheirPage && (
                <Button asChild variant="ghost">
                  <Link href={`/players/${player.id}`} prefetch={false}>
                    See the matches
                  </Link>
                </Button>
              )}
              <Button
                loading={busy}
                onClick={() =>
                  void onToOwnPage(uid, sayItsMe(uid, player.id))
                }
              >
                That&apos;s me
              </Button>
            </DialogFooter>
          </ThatsMe>
        )}
      </DialogContent>
    </Dialog>
  );
}
