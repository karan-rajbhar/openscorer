import { useQuery } from "@tanstack/react-query";
import { router, useNavigation, type Href } from "expo-router";
import { useAct } from "@/data/use-act";
import { forgetGone } from "@/search/opened";
import { Button } from "@/ui/button";
import { loadState } from "@/ui/load-state";
import { Bone, CouldNotLoad } from "@/ui/states";
import { T } from "@/ui/text";
import { previewDeleteTeam } from "~/app/teams/actions";
import { deleteTeamHere } from "~/lib/delete-team";
import { afterTeamDeleteHref, deleteTeamNote } from "~/lib/team-way-out";
import type { ViewProps } from "./team-sheet";

/** Longer than a page takes to slide away. */
const GONE_MS = 600;

/** The team, for good. First what needs it: only when nothing does, whoever runs it is asked. */
export function DeleteTeam({ d: { team }, onView, onClose }: ViewProps) {
  const navigation = useNavigation();
  const { act, busy } = useAct();
  const asked = useQuery({
    queryKey: ["app", "team-stays", team.id],
    queryFn: async () => {
      const answer = await previewDeleteTeam(team.id);
      if (answer.error) throw new Error(answer.error);
      return answer;
    },
    // Each time anew: they may have deleted its match since.
    gcTime: 0,
    retry: false,
  });
  const remove = () => void act(async () => {
    const answer = await deleteTeamHere(team.id);
    if (answer.error) return answer;
    onClose();
    forgetGone(team.id);
    // Who has opened another page meanwhile stays there.
    if (navigation.isFocused()) {
      if (router.canGoBack()) router.back();
      else router.replace(afterTeamDeleteHref(team.club_id) as Href);
    }
    // Read again before it has left, the page would say that there is no such team.
    await new Promise((left) => setTimeout(left, GONE_MS));
    return null;
  }, `${team.name} is deleted`);
  if (!asked.data) return loadState(asked) === "failed" ? <CouldNotLoad what="its matches" error={asked.error} onRetry={() => void asked.refetch()} /> : <Bone height={120} />;
  return asked.data.stays ? (
    <>
      <T>{asked.data.stays}</T>
      <Button wide look="ghost" label="Back" onPress={() => onView({ at: "menu" })} />
    </>
  ) : (
    <>
      <T c="muted">{deleteTeamNote(team.name)}</T>
      <Button testID="delete-team" wide look="danger" label="Delete it" busy={busy} onPress={remove} />
      <Button wide look="ghost" label="Keep it" onPress={onClose} />
    </>
  );
}
