import { Handshake } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useMatchSponsors } from "@/data/streams";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { T } from "@/ui/text";
import type { Match } from "~/lib/match-types";
import { keptBy, sponsorsOnStream, streamSponsors } from "~/lib/overlay/sponsor-items";
import { sceneOf, sponsorsFromLines } from "~/lib/overlay-state";
import { Logo } from "./logo";
import type { Desk } from "./use-desk";

export const SPONSORS = "Sponsors";
const LINE = "A line on the score bar";

/** What a match's stream has of its club's or its tournament's sponsors. `put`: what brings it up to date. */
export function useOnStream(matchId: string, { now }: Desk) {
  const theirs = useMatchSponsors(matchId).data;
  const { sponsors: on, sponsor: line } = sceneOf({}, now?.scene);
  // Not read: nothing to compare with.
  return { theirs, on, line, ...(theirs ? streamSponsors(on, theirs.sponsors) : { note: sponsorsOnStream(on.length), put: null }) };
}

/** The sponsors of one match: logos of its club or tournament, or names alone where there are none, and a line on the score bar. */
export function MatchSponsorsSheet({ match, desk }: { match: Pick<Match, "id" | "club_id" | "tournament_id">; desk: Desk }) {
  const { goes, choose } = desk;
  const { theirs, on, line, note, put } = useOnStream(match.id, desk);
  const kept = keptBy(match, theirs);
  // What was typed; until then what is on the stream.
  const [names, setNames] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const typed = names ?? on.map((s) => s.name).join("\n");
  const named = sponsorsFromLines(typed, on);
  const saying = said ?? line;
  return (
    <>
      {theirs?.sponsors.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {theirs.sponsors.map((s) => <View key={s.id} accessible accessibilityRole="image" accessibilityLabel={s.name}><Logo url={s.logo_url} on="light" width={96} height={56} /></View>)}
        </View>
      ) : null}
      <T>{note}</T>
      {put ? <Button testID="put-sponsors" wide label={on.length ? "Bring them up to date" : "Put them on the stream"} busy={goes(SPONSORS)} onPress={() => choose({ type: "SET_SPONSORS", sponsors: put }, SPONSORS)} /> : null}
      {kept ? (
        <List>
          <Row testID="kept-sponsors" icon={Handshake} title={kept.scope === "club" ? "The club's sponsors" : "The tournament's sponsors"} note="Its organisers add the logos there, once for all its matches" noteLines={0} onPress={() => go(`/sponsors/${kept.scope}/${kept.id}`)} />
        </List>
      ) : null}
      {theirs && !theirs.sponsors.length ? (
        <>
          <Field testID="sponsor-names" label="Names without a logo, one on each line" value={typed} onChangeText={setNames} multiline autoCapitalize="words" style={{ minHeight: 96, textAlignVertical: "top" }} />
          <Button testID="put-names" wide look="soft" label="Put these on the stream" busy={goes(SPONSORS)} disabled={named.map((s) => s.name).join("\n") === on.map((s) => s.name).join("\n")} onPress={() => choose({ type: "SET_SPONSORS", sponsors: named }, SPONSORS)} />
        </>
      ) : null}
      <Field testID="sponsor-line" label={LINE} placeholder="Presented by Smith Builders" value={saying} onChangeText={setSaid} maxLength={80} returnKeyType="done" />
      <Button testID="show-line" wide look="soft" label={saying.trim() || !line ? "Show it there" : "Take it off"} busy={goes(LINE)} disabled={saying.trim() === line} onPress={() => choose({ type: "SET_SPONSOR", sponsorText: saying }, LINE)} />
    </>
  );
}
