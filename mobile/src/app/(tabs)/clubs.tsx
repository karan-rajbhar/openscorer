import { Plus, Shield } from "lucide-react-native";
import { Directory, useWords } from "@/clubs/directory";
import { useClubs, useMyClubs } from "@/data/club";
import { useOpened } from "@/data/in-front";
import { IconButton } from "@/ui/button";
import { go } from "@/ui/go";

export default function Clubs() {
  const opened = useOpened();
  const look = useWords();
  const make = () => go("/clubs/create");
  return (
    <Directory
      title="Clubs" what="clubs" icon={Shield}
      actions={<IconButton icon={Plus} label="New club" look="soft" onPress={make} />}
      look={look}
      from={useClubs(look.words, opened)}
      mine={useMyClubs(opened)}
      noteOf={(c) => [c.location, c.team_count ? `${c.team_count} ${c.team_count === 1 ? "team" : "teams"}` : null].filter(Boolean).join(" · ")}
      onOpen={(c) => go(`/clubs/${c.id}`)}
      empty={{ note: "A club has its teams, members and tournaments on one page.", action: "New club", onAction: make }}
    />
  );
}
