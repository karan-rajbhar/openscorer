import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react-native";
import { Avatar } from "@/ui/avatar";
import { EntityCard } from "@/ui/entity";
import { go } from "@/ui/go";
import { ListPage } from "@/ui/list-page";
import { createClient } from "~/lib/firebase/client";

interface Row { id: string; full_name: string; avatar_url: string | null; username: string | null }

export default function Players() {
  const q = useQuery({
    queryKey: ["app", "players"],
    queryFn: async () => {
      const { data, error } = await createClient().from("users").select("id, full_name, avatar_url, username, name_lower").order("name_lower").limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as Row[];
    },
  });
  return (
    <ListPage
      rows={q.data} loading={q.isLoading} error={q.error} refetch={q.refetch}
      what="players" icon={Users} search="Name or @username"
      textOf={(p) => [p.full_name, p.username ? `@${p.username}` : null]}
      keyOf={(p) => p.id}
      render={(p) => <EntityCard title={p.full_name} note={p.username ? `@${p.username}` : null} lead={<Avatar name={p.full_name} url={p.avatar_url} size={44} />} onPress={() => go(`/players/${p.id}`)} />}
    />
  );
}
