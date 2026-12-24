import { View } from "react-native";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { T } from "@/ui/text";
import { useAuth } from "~/lib/auth";
import { useClubSuggestion } from "~/lib/hooks/useMatchQueries";
import type { Match } from "~/lib/match-types";
import { clubAnswered, useClubAnswered } from "./club-asked";
import { openClub } from "./match-sheet-store";

/**
 * A finished match in no club, with players of one of its scorer's: nobody
 * thinks of it by themselves, so it is asked until it is answered. It comes
 * late (three reads), so it stands below what is read and tapped first.
 */
export function ClubSuggestion({ match, scorer }: { match: Match; scorer: boolean }) {
  const { user } = useAuth();
  const { club } = useClubSuggestion(match, user?.id, scorer, useClubAnswered(match.id));
  if (!club) return null;
  return (
    <Card style={{ padding: 16, gap: 10 }}>
      <View style={{ gap: 4 }}>
        <T v="heading" accessibilityRole="header">{`Add this match to ${club.name}?`}</T>
        <T c="muted">Some of its players have played for the club before. Once it is added, what they did here counts for the club too.</T>
      </View>
      <Button testID="add-to-club" wide look="soft" label="Add it" onPress={() => openClub(match, club.id)} />
      <Button testID="not-a-club-match" wide look="ghost" label="Not a club match" onPress={() => clubAnswered(match.id)} />
    </Card>
  );
}
