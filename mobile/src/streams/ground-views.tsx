import { useQueryClient } from "@tanstack/react-query";
import { MonitorOff, Pencil, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { keepLink, type GroundLinks } from "@/data/streams";
import { useAct } from "@/data/use-act";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { useColors } from "@/ui/theme";
import { createStreamChannel, deleteStreamChannel, putMatchOnChannel, renameStreamChannel } from "~/app/overlay/channel/actions";
import type { StreamChannel } from "~/lib/overlay/channel-link";
import { GiveLink } from "./give-link";
import { groundLink, whatIsOn } from "./links";
import { cameThrough, cleanName } from "./sponsors";

/** What the sheet of the ground links' page shows. */
export type GroundView = { at: "new" } | { at: "one" | "rename" | "drop"; link: StreamChannel };

interface ViewProps extends GroundLinks {
  clubId: string;
  onView: (view: GroundView) => void;
  onClose: () => void;
}

/** Asks for a change to a link that is there, and shows it as it is then. */
function useChange() {
  const queries = useQueryClient();
  const { act, busy, what } = useAct();
  const change = (ask: () => ReturnType<typeof renameStreamChannel>, done: string, name?: string) => act(async () => {
    const answer = await ask();
    if (answer.data) keepLink(queries, answer.data);
    return answer;
  }, done, name);
  return { change, busy, what };
}

const NameField = ({ value, onChange }: { value: string; onChange: (name: string) => void }) => (
  <Field testID="ground-name" label="Name" placeholder="Main ground" value={value} onChangeText={onChange} maxLength={60} autoCapitalize="words" autoCorrect={false} returnKeyType="done" />
);

export function NewGround({ clubId, links, onView }: ViewProps) {
  const { act, busy } = useAct();
  const [name, setName] = useState("");
  const [before] = useState(() => links.map((l) => l.id));
  const called = cleanName(name);
  const add = () => {
    let made = links.find((l) => cameThrough(before, [l], called));
    return act(async () => {
      if (made) return null;
      const answer = await createStreamChannel(clubId, called);
      made = answer.data ?? undefined;
      return answer;
    }, `${called} is added`).then((added) => added && made && onView({ at: "one", link: made }));
  };
  return (
    <>
      <NameField value={name} onChange={setName} />
      <Button testID="add-ground" wide label="Add the link" busy={busy} disabled={!called} onPress={() => void add()} />
    </>
  );
}

export function OneGround({ link, names, onView }: ViewProps & { link: StreamChannel }) {
  const colors = useColors();
  const { change, busy, what } = useChange();
  const clear = () => change(() => putMatchOnChannel(link.id, null), `Nothing is on ${link.name} now`, "clear");
  return (
    <>
      <GiveLink link={groundLink(SITE_URL, link.id)} first="send" />
      <List>
        {link.match_id ? (
          <Row testID="clear-ground" icon={MonitorOff} title="Take the match off" note={whatIsOn(link, names)} disabled={busy} end={what === "clear" ? <ActivityIndicator color={colors.brand} /> : <View />} onPress={() => void clear()} />
        ) : null}
        <Row icon={Pencil} title="Rename" disabled={busy} onPress={() => onView({ at: "rename", link })} />
        <Row icon={Trash2} danger title="Delete the link" disabled={busy} onPress={() => onView({ at: "drop", link })} />
      </List>
    </>
  );
}

export function RenameGround({ link, onView }: ViewProps & { link: StreamChannel }) {
  const { change, busy } = useChange();
  const [name, setName] = useState(link.name);
  const called = cleanName(name);
  return (
    <>
      <NameField value={name} onChange={setName} />
      <Button testID="save-ground" wide label="Save" busy={busy} disabled={!called || called === link.name} onPress={() => void change(() => renameStreamChannel(link.id, called), "Saved").then((saved) => saved && onView({ at: "one", link }))} />
    </>
  );
}

export function DropGround({ link, onView, onClose }: ViewProps & { link: StreamChannel }) {
  const { act, busy } = useAct();
  return (
    <>
      <Button testID="drop-ground" wide look="danger" label="Delete the link" busy={busy} onPress={() => void act(() => deleteStreamChannel(link.id), `${link.name} is deleted`).then((deleted) => deleted && onClose())} />
      <Button wide look="ghost" label="Keep it" onPress={() => onView({ at: "one", link })} />
    </>
  );
}
