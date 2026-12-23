import { Stack } from "expo-router";
import { Plus, UsersRound } from "lucide-react-native";
import { Directory, useWords } from "@/clubs/directory";
import { useMyTeams, useTeams } from "@/data/team";
import { IconButton } from "@/ui/button";
import { go } from "@/ui/go";

export default function Teams() {
  const look = useWords();
  const mine = useMyTeams();
  const make = () => go("/teams/create");
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <IconButton icon={Plus} label="New team" onPress={make} /> }} />
      <Directory
        what="teams" icon={UsersRound}
        look={look}
        from={useTeams(look.words)}
        mine={mine.data ?? []}
        refreshMine={mine.refetch}
        noteOf={(t) => t.club?.name}
        onOpen={(t) => go(`/teams/${t.id}`)}
        empty={{ note: "A team has its squad, matches and record on one page.", action: "New team", onAction: make }}
      />
    </>
  );
}
