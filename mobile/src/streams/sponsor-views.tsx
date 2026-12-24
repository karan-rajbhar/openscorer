import { useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { ArrowDown, ArrowUp, Images, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Platform, View } from "react-native";
import { toast } from "@/bridge/toast";
import { useDraft } from "@/clubs/use-draft";
import { sendPhoto } from "@/data/photos";
import { requestIds } from "@/data/one-request";
import { keepSponsors } from "@/data/streams";
import { useAct } from "@/data/use-act";
import { shrinkLogo, type Cut } from "@/photo/picture";
import { Button, IconButton } from "@/ui/button";
import { Field } from "@/ui/field";
import { List, Row, SwitchRow } from "@/ui/list";
import { T } from "@/ui/text";
import { deleteSponsorLogo, saveSponsorLogos } from "~/app/overlay/sponsor-actions";
import type { Sponsor } from "~/lib/firebase/types";
import { onStream, SPONSORS_CHANGED } from "~/lib/overlay/sponsor-items";
import type { SponsorScope } from "~/lib/overlay/sponsors";
import { OnBoth } from "./logo";
import { cleanName, editsWith } from "./sponsors";

/** What the sheet of the sponsors' page shows. */
export type SponsorView = { at: "add" } | { at: "one" | "drop"; sponsor: Sponsor };

interface ViewProps {
  list: Sponsor[];
  scope: SponsorScope;
  id: string;
  onView: (view: SponsorView) => void;
  onClose: () => void;
}

/** An iPhone hands a picture over while its own window still slides away, and puts no sheet on the page before that is gone. */
const slidAway = () => new Promise<void>((then) => setTimeout(then, Platform.OS === "ios" ? 500 : 0));

/** From the phone's own pictures; null when none was chosen, or it could not be opened (said here). */
export async function chooseLogo(): Promise<Cut | null> {
  try {
    // Android may close the app behind its gallery. What was chosen there then waits to be asked for, once.
    const lost = await ImagePicker.getPendingResultAsync();
    const { assets } = lost && "assets" in lost && lost.assets ? lost : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, exif: false });
    if (!assets?.[0]) return null;
    const [cut] = await Promise.all([shrinkLogo(assets[0]), slidAway()]);
    return cut;
  } catch {
    toast.error("That picture could not be opened. Try another one.");
    return null;
  }
}

const EMPTY = { cut: null as Cut | null, name: "" };
const drafts = new Map<string, typeof EMPTY>();
/** Not in the sheet: closed after a lost answer and opened again, it asks for the same sponsor. */
const requests = requestIds();

export const isBegun = (id: string): boolean => Boolean(drafts.get(id)?.cut);
export const begin = (id: string, cut: Cut) => drafts.set(id, { ...(drafts.get(id) ?? EMPTY), cut });

const NameField = ({ value, onChange }: { value: string; onChange: (name: string) => void }) => (
  <Field testID="sponsor-name" label="Name" value={value} onChangeText={onChange} maxLength={60} autoCapitalize="words" autoCorrect={false} returnKeyType="done" />
);

export function AddSponsor({ scope, id, onClose }: ViewProps) {
  const { act, busy } = useAct();
  const { now: { cut, name }, set, done } = useDraft(drafts, id, EMPTY);
  const [opening, setOpening] = useState(false);
  const called = cleanName(name);
  const chooseAnother = async () => {
    setOpening(true);
    const chosen = await chooseLogo();
    setOpening(false);
    if (chosen) set({ cut: chosen });
  };
  const add = (logo: Cut) => act(async () => {
    const what = `${id} ${called} ${logo.uri}`;
    const problem = await sendPhoto({ kind: "sponsor", id, scope, name: called, slots: ["corner"], request: requests.of(what) }, logo);
    if (!problem) {
      requests.done(what);
      done();
    }
    return { error: problem };
  }, `${called} is added`).then((added) => added && onClose());
  return (
    <>
      {cut ? <OnBoth url={cut.uri} /> : null}
      <Button look="soft" size="sm" icon={Images} label={cut ? "Choose another picture" : "Choose a picture"} busy={opening} disabled={busy} onPress={() => void chooseAnother()} />
      <NameField value={name} onChange={(v) => set({ name: v })} />
      <Button testID="add-sponsor" wide label="Add the sponsor" busy={busy} disabled={!cut || !called || opening} onPress={() => cut && void add(cut)} />
    </>
  );
}

export function OneSponsor({ list, sponsor, scope, id, onView, onClose }: ViewProps & { sponsor: Sponsor }) {
  const queries = useQueryClient();
  const { act, busy } = useAct();
  const was = { name: sponsor.name, shown: onStream(sponsor), at: list.findIndex((s) => s.id === sponsor.id) };
  const [name, setName] = useState(was.name);
  const [shown, setShown] = useState(was.shown);
  const [at, setAt] = useState(was.at);
  const called = cleanName(name);
  const changed = called !== was.name || shown !== was.shown || at !== was.at;
  const save = () => act(async () => {
    const answer = await saveSponsorLogos(scope, id, editsWith(list, sponsor.id, { name: called, shown, at }));
    if (answer.data) keepSponsors(queries, scope, id, answer.data);
    // They are read again, as after every answer: the list is what there is to see.
    else if (answer.error === SPONSORS_CHANGED) onClose();
    return answer;
  }, "Saved").then((saved) => saved && onClose());
  return (
    <>
      <OnBoth url={sponsor.logo_url} />
      <NameField value={name} onChange={setName} />
      <List>
        <SwitchRow testID="sponsor-shown" title="Show it on the stream" note="Top right, 20 seconds at a time" on={shown} onToggle={() => setShown(!shown)} />
        {list.length > 1 ? (
          <Row
            title="Its turn"
            end={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <IconButton look="outline" icon={ArrowUp} label="Earlier" disabled={at === 0} onPress={() => setAt(at - 1)} />
                <T v="label" figures accessibilityLiveRegion="polite">{`${at + 1} of ${list.length}`}</T>
                <IconButton look="outline" icon={ArrowDown} label="Later" disabled={at === list.length - 1} onPress={() => setAt(at + 1)} />
              </View>
            }
          />
        ) : null}
      </List>
      <Button testID="save-sponsor" wide label="Save" busy={busy} disabled={!changed || !called} onPress={() => void save()} />
      <List><Row testID="remove-sponsor" icon={Trash2} danger title="Remove the sponsor" disabled={busy} onPress={() => onView({ at: "drop", sponsor })} /></List>
    </>
  );
}

export function DropSponsor({ sponsor, scope, id, onView, onClose }: ViewProps & { sponsor: Sponsor }) {
  const queries = useQueryClient();
  const { act, busy } = useAct();
  const remove = () => act(async () => {
    const answer = await deleteSponsorLogo(scope, id, sponsor.id);
    if (answer.data) keepSponsors(queries, scope, id, answer.data);
    return answer;
  }, `${sponsor.name} is removed`).then((removed) => removed && onClose());
  return (
    <>
      <Button testID="drop-sponsor" wide look="danger" label="Remove the sponsor" busy={busy} onPress={() => void remove()} />
      <Button wide look="ghost" label="Keep it" onPress={() => onView({ at: "one", sponsor })} />
    </>
  );
}
