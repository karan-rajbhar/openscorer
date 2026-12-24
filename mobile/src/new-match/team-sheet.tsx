import { Check, Plus } from "lucide-react-native";
import { Fragment, useState } from "react";
import { ActivityIndicator, Keyboard, View } from "react-native";
import { toast } from "@/bridge/toast";
import { useSending } from "@/data/use-sending";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { firstOf, squadWords, teamsToList, type Side } from "./setup";
import type { NewMatch } from "./use-new-match";

/** The team for a side: one tap for those of the last matches, a word typed for any other, and a new one by its name. */
export function TeamSheet({ m, open, side, onClose, onPicked }: { m: NewMatch; open: boolean; side: Side; onClose: () => void; onPicked: () => void }) {
  return (
    <Sheet open={open} tall onClose={onClose} title={m.names[side]}>
      <Teams key={side} m={m} side={side} onPicked={onPicked} />
    </Sheet>
  );
}

function Teams({ m, side, onPicked }: { m: NewMatch; side: Side; onPicked: () => void }) {
  const colors = useColors();
  const [query, setQuery] = useState("");
  const [most, setMost] = useState(30);
  const { busy, there, once } = useSending("new-match-team");
  const making = busy !== null;
  const typed = query.trim().replace(/\s+/g, " ");
  const choices = m.choices[side];
  const groups = teamsToList(choices, m.recentTeamIds, typed);
  const { shown, left } = firstOf(groups, most);
  const chosen = m.sides[side]?.id;
  const taken = m.sides[side === 1 ? 2 : 1]?.id;
  const everyone = choices.flatMap((g) => g.teams);
  const alike = everyone.some((t) => t.name.toLowerCase() === typed.toLowerCase());
  const pick = (id: string) => {
    Keyboard.dismiss();
    m.choose(side, id);
    onPicked();
  };
  const make = () => once("make", async () => {
    const team = await m.makeTeam(typed);
    if (team && there.current) pick(team.id);
    // This sheet was closed meanwhile, and another team may be chosen by now.
    else if (team) toast.success(`${team.name} is in your teams now`);
  });
  return (
    <>
      <SearchField autoFocus={m.mayMake && !everyone.some((t) => t.id !== taken)} value={query} onChange={setQuery} placeholder={m.mayMake ? "Find or name a team" : "Find a team"} />
      {shown.map((g) => (
        <Fragment key={g.label}>
          {groups.length > 1 ? <T v="label" c="muted">{g.label}</T> : null}
          <List>
            {g.teams.map((t) => (
              <Row
                key={t.id} testID={`team-${t.name}`} title={t.name} note={t.id === taken ? "Already the other team" : squadWords(t)} disabled={t.id === taken} chosen={t.id === chosen}
                lead={<Crest name={t.name} short={t.short_name} url={t.logo_url} size={36} />} end={t.id === chosen ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => pick(t.id)}
              />
            ))}
          </List>
        </Fragment>
      ))}
      {left > 0 ? <Button wide look="soft" label={`Show ${left} more`} onPress={() => setMost(most + 100)} /> : null}
      {m.loading ? <Bone height={64} /> : null}
      {m.mayMake && typed.length > 1 ? (
        <List>
          <Row
            testID="make-team" icon={Plus} title={`Make a new team "${typed}"`} disabled={making || !m.online}
            note={!m.online ? "Needs internet" : alike ? "Another one of this name" : "Add its players now, or while you score"}
            end={making ? <ActivityIndicator color={colors.brand} /> : <View />} onPress={() => void make()}
          />
        </List>
      ) : null}
      {groups.length === 0 && !m.loading && !(m.mayMake && typed.length > 1) ? <T c="muted" center>{typed ? "No team of that name here." : nobody(m, side)}</T> : null}
      {/* Without this, people make a copy of a team that is there. */}
      {side === 2 && !m.tournament && !m.club && (m.tournaments.length > 0 || m.clubs.length > 0) ? <T v="small" c="muted" center>For a team of a club or a tournament, choose that first, in the row under the overs.</T> : null}
    </>
  );
}

function nobody(m: NewMatch, side: Side): string {
  if (!m.tournament) return `${m.club ? "No team is in the club" : "You have no teams"} yet. Type a name to make one.`;
  if (m.organises) return "No team has joined yet. Type a name to make one.";
  return side === 1 ? "None of your teams plays in this tournament. Its organiser can start a match." : "No other team has joined yet.";
}
