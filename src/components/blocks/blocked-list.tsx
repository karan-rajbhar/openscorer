"use client";

import { UserRoundX } from "lucide-react";
import { toast } from "sonner";
import type { BlockedPerson } from "~/app/blocked/actions";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { EmptyState } from "~/components/ds/empty-state";
import { ListCard, ListRow } from "~/components/ds/list";
import { PlayerLink } from "~/components/ds/player-link";
import { useBlockedAnew } from "~/lib/blocks/use-blocks";
import { NOBODY_BLOCKED, NOBODY_BLOCKED_NOTE } from "~/lib/blocks/words";
import { playerPath } from "~/lib/player-ref";
import { useBlocking } from "./block-dialog";

function Person({ person }: { person: BlockedPerson }) {
  const { busy, set } = useBlocking(person);
  const unblock = async () => {
    const problem = await set(false);
    if (problem) toast.error(problem);
  };
  return (
    <ListRow
      leading={<Avatar name={person.name} src={person.photo} />}
      title={
        <span className="whitespace-normal wrap-anywhere">
          <PlayerLink name={person.name} href={playerPath(person)} />
        </span>
      }
      subtitle={person.username && `@${person.username}`}
      trailing={
        <Button
          size="sm"
          variant="outline"
          loading={busy}
          aria-label={`Unblock ${person.name}`}
          onClick={() => void unblock()}
        >
          Unblock
        </Button>
      }
    />
  );
}

/** Whom somebody blocked, each with the way back. */
export function BlockedList({ people }: { people: BlockedPerson[] }) {
  useBlockedAnew();
  if (people.length === 0) {
    return (
      <EmptyState
        icon={UserRoundX}
        title={NOBODY_BLOCKED}
        description={NOBODY_BLOCKED_NOTE}
      />
    );
  }
  return (
    <ListCard>
      {people.map((person) => (
        <Person key={person.id} person={person} />
      ))}
    </ListCard>
  );
}
