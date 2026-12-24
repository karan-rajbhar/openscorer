import { router, useLocalSearchParams, type Href } from "expo-router";
import { CalendarDays, Search as SearchIcon, Shield, Trophy, Users, UsersRound } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { searchState, useMatchSearch, useWho } from "@/data/matches";
import { SHOWN, useNames } from "@/data/search";
import { useSettled } from "@/data/use-settled";
import { MatchRows } from "@/matches/match-rows";
import { NotLoaded } from "@/matches/not-loaded";
import { listPath, matchItem, type Item } from "@/search/items";
import { forgetOpened, rememberOpened, useOpenedItems } from "@/search/opened";
import { Avatar, Crest } from "@/ui/avatar";
import { SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { ON_DRAG } from "@/ui/keyboard-room";
import { List, Row, SectionTitle } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Empty } from "@/ui/states";
import { useColors } from "@/ui/theme";
import { useBlocked, useShownMatches } from "~/lib/blocks/use-blocks";

/** A list that is a tab: back down to it, not a second set of tabs on top. */
const toTab = (path: string) => router.dismissTo(`${path}&at=${Date.now()}` as Href);

/** Each kind has its list, which looks through all of them. */
const LISTS = [
  { list: "players", title: "Players", icon: Users, open: go },
  { list: "teams", title: "Teams", icon: UsersRound, open: go },
  { list: "clubs", title: "Clubs", icon: Shield, open: toTab },
  { list: "tournaments", title: "Tournaments", icon: Trophy, open: toTab },
] as const;

/** Anybody and anything by name; before a letter is typed, what was opened from here last. */
export default function Search() {
  const colors = useColors();
  const { q = "" } = useLocalSearchParams<{ q?: string }>();
  const [typed, setTyped] = useState(q);
  const asked = typed.trim();
  const enough = asked.length >= 2;
  const words = useSettled(enough ? asked : "");
  const names = useNames(words);
  const matches = useMatchSearch(words, SHOWN + 1);
  const states = [names, matches].map(searchState);
  const answered = words === asked && states.every((s) => s === "ready");
  const stuck = words === asked && states.includes("failed");
  const blocked = useBlocked();
  const shown = (items: Item[] = []) => items.filter((i) => !blocked.has(i.by ?? ""));
  const { who } = useWho(false);
  const shownMatches = useShownMatches(who?.teamIds);
  // What was found for the words before stays in sight while these are looked for.
  const foundNames = stuck && names.isPlaceholderData ? undefined : names.data;
  const foundMatches = shownMatches((stuck && matches.isPlaceholderData ? undefined : matches.data) ?? []);
  const none = answered && !foundMatches.length && LISTS.every(({ list }) => !shown(foundNames?.[list]).length);
  const opened = shown(useOpenedItems());
  return (
    <Screen keyboardDismissMode={ON_DRAG}>
      <SearchField autoFocus={!q} value={typed} onChange={setTyped} placeholder="Player, team, match, club" />
      {!enough ? (
        opened.length ? (
          <>
            <SectionTitle title="Opened lately" action="Clear" onAction={forgetOpened} />
            <Items items={opened} />
          </>
        ) : <Empty icon={SearchIcon} title="Find anyone or anything" note="Type at least two letters." />
      ) : none ? (
        <>
          <Empty icon={SearchIcon} title={`Nothing found for "${asked}"`} note="Try one word of the name, or only how it begins. Or look through the lists:" />
          <List>
            {LISTS.map(({ list, title, icon, open }) => <Row key={list} icon={icon} title={`All ${title.toLowerCase()}`} onPress={() => open(listPath(list, ""))} />)}
          </List>
        </>
      ) : (
        <>
          {!answered && !stuck && !foundNames && !foundMatches.length ? <ActivityIndicator color={colors.brand} /> : null}
          {stuck ? <NotLoaded what="everything" error={names.error ?? matches.error} onRetry={() => [names, matches].forEach((f) => { if (searchState(f) === "failed") void f.refetch(); })} /> : null}
          <View style={{ gap: 14, opacity: answered || stuck ? 1 : 0.5 }}>
            {LISTS.slice(0, 2).map((of) => <Group key={of.list} {...of} items={shown(foundNames?.[of.list])} words={words} />)}
            {foundMatches.length ? (
              <>
                <SectionTitle title="Matches" action={foundMatches.length > SHOWN ? "Show all" : undefined} onAction={() => toTab(listPath("matches", words))} />
                <MatchRows dated matches={foundMatches.slice(0, SHOWN)} onOpen={(m) => rememberOpened(matchItem(m))} />
              </>
            ) : null}
            {LISTS.slice(2).map((of) => <Group key={of.list} {...of} items={shown(foundNames?.[of.list])} words={words} />)}
          </View>
        </>
      )}
    </Screen>
  );
}

/** What was found of one kind, and the way to all of them. */
function Group({ list, title, open, items, words }: Pick<(typeof LISTS)[number], "list" | "title" | "open"> & { items: Item[]; words: string }) {
  if (!items.length) return null;
  return (
    <>
      <SectionTitle title={title} action={items.length > SHOWN ? "Show all" : undefined} onAction={() => open(listPath(list, words))} />
      <Items items={items.slice(0, SHOWN)} />
    </>
  );
}

const Items = ({ items }: { items: Item[] }) => (
  <List>
    {items.map((item) => <Row key={item.path} title={item.title} note={item.note} lead={<Lead {...item} />} onPress={() => { rememberOpened(item); go(item.path); }} />)}
  </List>
);

/** A face, a crest, or the sign of what has neither. */
function Lead({ kind, title, short, image }: Item) {
  const colors = useColors();
  if (kind === "player") return <Avatar name={title} url={image} size={36} />;
  if (kind === "team" || kind === "club") return <Crest name={title} short={short} url={image} size={36} />;
  const Icon = kind === "match" ? CalendarDays : Trophy;
  return <View style={{ width: 36, alignItems: "center" }}><Icon size={21} color={colors.mutedText} /></View>;
}
