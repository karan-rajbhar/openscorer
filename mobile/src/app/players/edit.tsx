import { useQueryClient } from "@tanstack/react-query";
import { router, Stack, useNavigation, usePreventRemove } from "expo-router";
import { LogIn, UserRound } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Keyboard } from "react-native";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { usePlayerPage, type PlayerPage } from "@/data/player";
import { MyPhoto } from "@/photo/my-photo";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Detail } from "@/ui/detail";
import { Field, type FieldRef } from "@/ui/field";
import { go } from "@/ui/go";
import { Sheet } from "@/ui/sheet";
import { Empty } from "@/ui/states";
import { checkUsernameAvailability, updateProfile, updateUsername } from "~/app/players/actions";
import { useAuth } from "~/lib/auth";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { BATTING_HANDS, BOWLING_STYLES, LOCATION_MAX, PLAYING_ROLES } from "~/lib/player-profile";
import { cleanHandle, USERNAME_MAX_LENGTH, validateUsername } from "~/lib/username";

export default function EditProfile() {
  const { user } = useAuth();
  const page = usePlayerPage(user?.id ?? "");
  if (!user) return <Empty icon={LogIn} title="Sign in to edit your profile" action="Sign in" onAction={() => go("/sign-in")} />;
  return <Detail query={page} what="player" icon={UserRound}>{(d) => <Form key={d.user.id} user={d.user} />}</Detail>;
}

const squash = (v: string) => v.trim().replace(/\s+/g, " ");

function Form({ user }: { user: PlayerPage["user"] }) {
  const queries = useQueryClient();
  const { refreshUser } = useAuth();
  const navigation = useNavigation();
  const before = {
    name: user.full_name, handle: user.username ?? "", location: user.location ?? "",
    role: user.playing_role ?? "", hand: user.batting_hand ?? "", style: user.bowling_style ?? "",
  };
  // Only what was changed here: all of it is saved, and the rest must be as
  // it is by then, not as it was when the page opened.
  const [typed, setTyped] = useState<Partial<typeof before>>({});
  const now = { ...before, ...typed };
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [refusedHandle, setRefusedHandle] = useState<{ handle: string; why: string } | null>(null);
  const set = (key: keyof typeof before) => (value: string) => setTyped((v) => ({ ...v, [key]: value }));

  const name = squash(now.name);
  const handle = cleanHandle(now.handle);
  const newHandle = handle !== before.handle;
  const newDetails = name !== before.name || squash(now.location) !== before.location || (["role", "hand", "style"] as const).some((k) => now[k] !== before[k]);
  const changed = newHandle || newDetails;
  const check = useHandleCheck(handle, newHandle);
  const handleProblem = refusedHandle?.handle === handle ? refusedHandle.why : check.problem;
  const nameProblem = name.length < 2 ? "At least 2 letters" : null;
  const handleField = useRef<FieldRef>(null);
  const placeField = useRef<FieldRef>(null);
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  usePreventRemove(changed && !saved, ({ data }) => setLeaving(() => () => navigation.dispatch(data.action)));

  /** What could not be saved, or null. */
  const send = async (): Promise<string | null> => {
    if (newHandle) {
      const res = await updateUsername(handle);
      if (!res.success) {
        const why = res.error ?? "That username cannot be used.";
        setRefusedHandle({ handle, why });
        return why;
      }
    }
    if (!newDetails) return null;
    const res = await updateProfile({ full_name: name, location: squash(now.location), playing_role: now.role, batting_hand: now.hand, bowling_style: now.style });
    return res.success ? null : (res.error ?? "Could not save your profile. Try again.");
  };
  const save = async () => {
    setSaving(true);
    const problem = await send().catch(() => NETWORK_ERROR_MESSAGE);
    setSaving(false);
    if (problem) return void toast.error(problem);
    setSaved(true);
    play("sent");
    toast.success("Profile saved");
    void refreshUser();
    void queries.invalidateQueries({ queryKey: ["app"] });
  };
  useEffect(() => {
    if (saved) router.back();
  }, [saved]);

  return (
    <>
      {/* In the bar, so that it is in sight whatever was changed. */}
      <Stack.Screen options={{ headerRight: () => <Button testID="save-profile" size="sm" label="Save" busy={saving} disabled={!changed || Boolean(nameProblem || handleProblem)} onPress={() => { Keyboard.dismiss(); void save(); }} /> }} />
      <MyPhoto name={name || before.name} url={user.avatar_url} size={112} />
      <Field testID="edit-name" label="Name" value={now.name} onChangeText={set("name")} error={nameProblem} maxLength={60} autoComplete="name" autoCapitalize="words" autoCorrect={false} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => handleField.current?.focus()} />
      <Field
        ref={handleField} testID="edit-handle" label="Username" value={now.handle} onChangeText={set("handle")} maxLength={USERNAME_MAX_LENGTH + 1}
        returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => placeField.current?.focus()}
        autoCapitalize="none" autoCorrect={false} autoComplete="off" placeholder="yourname" error={handleProblem} hint={check.hint ?? "People can find you by it."}
      />
      <Field ref={placeField} testID="edit-location" label="Location" value={now.location} onChangeText={set("location")} maxLength={LOCATION_MAX} placeholder="City or town" autoCapitalize="words" autoCorrect={false} returnKeyType="done" />
      <Choices label="Main role" items={PLAYING_ROLES} value={now.role} onChange={set("role")} />
      <Choices label="Batting" items={BATTING_HANDS} value={now.hand} onChange={set("hand")} />
      <Choices label="Bowling" items={BOWLING_STYLES} value={now.style} onChange={set("style")} />
      <Sheet open={leaving !== null} onClose={() => setLeaving(null)} title="Leave without saving?" note="What you changed here will be lost.">
        <Button wide label="Keep editing" onPress={() => setLeaving(null)} />
        <Button wide look="danger" label="Leave" onPress={() => { const leave = leaving; setLeaving(null); leave?.(); }} />
      </Sheet>
    </>
  );
}

/** Whether the username can be had, asked once the typing stops. */
function useHandleCheck(handle: string, changed: boolean): { problem: string | null; hint: string | null } {
  const [answer, setAnswer] = useState<{ handle: string; problem: string | null } | null>(null);
  const rule = changed ? validateUsername(handle) : null;
  const ask = Boolean(rule?.isValid);
  useEffect(() => {
    if (!ask) return;
    let current = true;
    const timer = setTimeout(() => {
      // Without an answer nothing is said: saving asks again.
      void checkUsernameAvailability(handle).then((r) => current && setAnswer({ handle, problem: r.available ? null : (r.error ?? "That username is taken.") }), () => undefined);
    }, 450);
    return () => { current = false; clearTimeout(timer); };
  }, [handle, ask]);
  if (!rule) return { problem: null, hint: null };
  if (!rule.isValid) return { problem: rule.error ?? "That username cannot be used.", hint: null };
  if (answer?.handle !== handle) return { problem: null, hint: "Checking…" };
  return { problem: answer.problem, hint: `@${handle} is free.` };
}
