import { Ban } from "lucide-react-native";
import { ActivityIndicator } from "react-native";
import { useAct } from "@/data/use-act";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { Row } from "@/ui/list";
import { T } from "@/ui/text";
import { useAuth } from "~/lib/auth";
import { useBlocked, useSetBlocked } from "~/lib/blocks/use-blocks";
import { BLOCK_DOES, blockedNow, unblockedNow, type Whom } from "~/lib/blocks/words";

/** Blocks somebody, or no longer: `then`, once it is done and its sheet is still there. */
export function useBlocking(whom: Whom, then: () => void) {
  const { act, busy } = useAct();
  const setBlocked = useSetBlocked();
  const set = (blocked: boolean) =>
    void act(async () => ({ error: await setBlocked(whom.id, blocked) }), (blocked ? blockedNow : unblockedNow)(whom)).then((done) => done && then());
  return { busy, set };
}

/** What blocking does, said before it is done. Who is not signed in does that first, and finds this again. */
export function BlockView({ whom, onClose }: { whom: Whom; onClose: () => void }) {
  const { user } = useAuth();
  const { busy, set } = useBlocking(whom, onClose);
  return (
    <>
      {BLOCK_DOES.map((line) => <T key={line} c="muted">{line}</T>)}
      {user
        ? <Button testID="block" wide look="danger" label="Block" busy={busy} onPress={() => set(true)} />
        : <Button testID="sign-in-to-block" wide label="Sign in to block" onPress={() => go("/sign-in?known=1")} />}
      <Button wide look="ghost" label="Not now" onPress={onClose} />
    </>
  );
}

/** Block, which is asked about first, or Unblock, which is not. */
export function BlockRow({ whom, onBlock, onClose }: { whom: Whom; onBlock: () => void; onClose: () => void }) {
  const { busy, set } = useBlocking(whom, onClose);
  const blocked = useBlocked().has(whom.id);
  return (
    <Row
      icon={Ban} title={`${blocked ? "Unblock" : "Block"} ${whom.name || "this player"}`} titleLines={0}
      end={busy ? <ActivityIndicator /> : undefined} disabled={busy} onPress={() => (blocked ? set(false) : onBlock())}
    />
  );
}
