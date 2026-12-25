import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Bell, Flag, HardDrive, KeyRound, PencilLine, ScrollText, UserRound, Users, type LucideIcon } from "lucide-react-native";
import { useState, useSyncExternalStore } from "react";
import { Keyboard } from "react-native";
import { toast } from "@/bridge/toast";
import { useKeptFresh } from "@/data/in-front";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { deleteOwnAccount, getRunAlone } from "~/app/account/actions";
import { useAuth } from "~/lib/auth";
import { ALONE_SHOWN, aloneRows, DELETE_ACCOUNT, DELETE_WORD, unsentBefore } from "~/lib/delete-account-words";
import { confirmsMatchDelete } from "~/lib/match-delete";
import { whyNotDone } from "~/lib/network-error";
import { getTotalPendingCount } from "~/lib/offline-queue";

const GOES = [KeyRound, UserRound, Users, Bell];
const STAYS = [ScrollText, PencilLine, Flag, HardDrive];
const never = () => () => undefined;

/** Read before it is done: none of it is cut. */
const Points = ({ title, points, icons }: { title: string; points: string[][]; icons: LucideIcon[] }) => (
  <>
    <SectionTitle title={title} />
    <List>
      {points.map(([what, more], i) => <Row key={what} icon={icons[i]} title={what!} note={more} titleLines={0} noteLines={0} />)}
    </List>
  </>
);

export default function DeleteAccount() {
  const { user, loading, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // Signed out by it, the page stays as it is until it has gone.
  const alone = useQuery({ queryKey: ["run-alone", user?.id], queryFn: getRunAlone, enabled: Boolean(user), placeholderData: keepPreviousData });
  // Back from handing one on, it is not in the list any more.
  useKeptFresh([[alone, 0]]);
  const rows = aloneRows(alone.data ?? []);
  const cut = !all && rows.length > ALONE_SHOWN;
  // At every drawing: the compiler makes a plain call only once, and the page stays there behind a match scored from it.
  const unsent = unsentBefore(useSyncExternalStore(never, getTotalPendingCount));
  const remove = async () => {
    Keyboard.dismiss();
    setBusy(true);
    setProblem(null);
    const answer = await deleteOwnAccount(typed).catch((e: unknown) => ({ success: false, error: whyNotDone(e) }));
    if (!answer.success) {
      setBusy(false);
      return setProblem(answer.error);
    }
    await signOut().catch(() => undefined);
    // Home comes up with it: long enough to be read all the same.
    toast.success(DELETE_ACCOUNT.done, { duration: 6_000 });
    router.dismissTo("/");
  };
  return (
    <Screen>
      <T>{DELETE_ACCOUNT.lead}</T>
      <Points title="What goes" points={DELETE_ACCOUNT.goes} icons={GOES} />
      <Points title="What stays" points={DELETE_ACCOUNT.stays} icons={STAYS} />
      {user || busy ? (
        <>
          {rows.length > 0 ? (
            <>
              <SectionTitle title={DELETE_ACCOUNT.alone} action={cut ? "Show all" : undefined} onAction={() => setAll(true)} />
              <T v="small" c="muted">{DELETE_ACCOUNT.handOn}</T>
              <List>
                {(cut ? rows.slice(0, ALONE_SHOWN) : rows).map(({ path, title, note }) => <Row key={path} title={title} note={note} onPress={() => go(path)} />)}
              </List>
            </>
          ) : loadState(alone) === "loading" ? <Bone height={60} />
          : loadState(alone) === "failed" ? <T c="muted">{DELETE_ACCOUNT.notRead}</T> : null}
          {unsent ? <T c="danger">{unsent}</T> : null}
          <Field
            testID="delete-word" label={DELETE_ACCOUNT.typeIt} value={typed} onChangeText={setTyped} error={problem} hint={user?.email ? `Signed in as ${user.email}` : undefined}
            editable={!busy} autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="done"
          />
          <Button wide look="danger" testID="delete-account" label={DELETE_ACCOUNT.button} busy={busy} disabled={!confirmsMatchDelete(typed, DELETE_WORD)} onPress={() => void remove()} />
        </>
      ) : loading ? null : (
        <>
          <Button wide label="Sign in" onPress={() => go("/sign-in")} />
          <T v="small" c="muted">{DELETE_ACCOUNT.help}</T>
        </>
      )}
    </Screen>
  );
}
