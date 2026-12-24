import { useQuery } from "@tanstack/react-query";
import { Ban } from "lucide-react-native";
import { useState } from "react";
import { useBlocking } from "@/blocks/block-view";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { getBlockedPeople, type BlockedPerson } from "~/app/blocked/actions";
import { useAuth } from "~/lib/auth";
import { useBlockedAnew } from "~/lib/blocks/use-blocks";
import { BLOCKED_NOTE, NOBODY_BLOCKED, NOBODY_BLOCKED_NOTE } from "~/lib/blocks/words";

function Unblock({ whom, onDone, onClose }: { whom: BlockedPerson; onDone: () => void; onClose: () => void }) {
  const { busy, set } = useBlocking(whom, onDone);
  return (
    <>
      <T c="muted">You see them and what they made again, and they can add you to things again. They are not told.</T>
      <Button testID="unblock" wide label="Unblock" busy={busy} onPress={() => set(false)} />
      <Button wide look="ghost" label="Not now" onPress={onClose} />
    </>
  );
}

export default function Blocked() {
  const { user, loading } = useAuth();
  useBlockedAnew();
  const query = useQuery({
    queryKey: ["blocked-people", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await getBlockedPeople();
      if (!data) throw new Error(error ?? "");
      return data;
    },
  });
  const [asked, setAsked] = useState<{ open: boolean; whom: BlockedPerson } | null>(null);
  const close = () => setAsked((was) => was && { ...was, open: false });
  const people = query.data;
  if (!user && !loading) return <Screen><Empty icon={Ban} title="Sign in to see whom you blocked" action="Sign in" onAction={() => go("/sign-in?known=1")} /></Screen>;
  return (
    <Screen refresh={query.refetch}>
      {!people ? (loadState(query) === "failed" ? <CouldNotLoad what="whom you blocked" error={query.error} onRetry={() => void query.refetch()} /> : <Bone height={150} />)
        : people.length === 0 ? <Empty icon={Ban} title={NOBODY_BLOCKED} note={NOBODY_BLOCKED_NOTE} />
        : (
          <>
            <T c="muted">{BLOCKED_NOTE}</T>
            <List>
              {people.map((whom) => <Row key={whom.id} title={whom.name} titleLines={0} note="Tap to unblock" lead={<Avatar name={whom.name} url={whom.photo} size={40} />} onPress={() => setAsked({ open: true, whom })} />)}
            </List>
          </>
        )}
      {asked ? <Sheet open={asked.open} onClose={close} title={`Unblock ${asked.whom.name}?`}><Unblock whom={asked.whom} onDone={() => { close(); void query.refetch(); }} onClose={close} /></Sheet> : null}
    </Screen>
  );
}
