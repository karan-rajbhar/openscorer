import type { ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Row } from "@/ui/list";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import type { PlayerSearchState } from "~/lib/hooks/usePlayerSearch";
import { typedHandle, type FoundPlayer } from "~/lib/player-search";

/** Somebody to choose, with what tells two of one name apart. `why`: they cannot be chosen. */
export const FoundRow = ({ player, hint, why, ...row }: { player: FoundPlayer; hint: string; why?: string | null; chosen?: boolean; disabled?: boolean; end?: ReactNode; onPress: () => void }) => (
  <Row {...row} title={player.name} note={why ?? hint} noteLines={0} lead={<Avatar name={player.name} url={player.photo} size={36} />} end={why ? <View /> : row.end} disabled={row.disabled || Boolean(why)} />
);

/**
 * Where the search stands. One that failed must not look like "nobody has that name": that is how people come to be there twice.
 * `besides`: somebody of that name is there, and left out.
 */
export function SearchNote({ search, typed, found, besides = false }: { search: PlayerSearchState; typed: string; found: number; besides?: boolean }) {
  const colors = useColors();
  const handle = typedHandle(typed);
  if (search.status === "searching") return <ActivityIndicator color={colors.brand} accessibilityLabel="Searching" />;
  if (search.status === "failed") {
    return (
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <T v="small" c="warning" style={{ flexShrink: 1 }}>{`Could not check whether "${typed}" is on OpenScorer already.`}</T>
        <Button size="sm" look="soft" label="Try again" onPress={search.retry} />
      </View>
    );
  }
  if (search.status !== "done") return null;
  if (!found) return <T v="small" c="muted" center>{handle === null ? `Nobody${besides ? " else" : ""} on OpenScorer is called "${typed}".` : `Nobody has the username @${handle}.`}</T>;
  return search.more ? <T v="small" c="muted" center>There are more. Type more of the name, or their @username.</T> : null;
}
