import { useLocalSearchParams } from "expo-router";
import { Handshake, Plus } from "lucide-react-native";
import { useState } from "react";
import { useSponsors } from "@/data/streams";
import { Logo } from "@/streams/logo";
import { Refused } from "@/streams/refused";
import { AddSponsor, begin, chooseLogo, DropSponsor, isBegun, OneSponsor, type SponsorView } from "@/streams/sponsor-views";
import { MOST_SPONSORS, whereShown } from "@/streams/sponsors";
import { Button } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { Empty } from "@/ui/states";
import { T } from "@/ui/text";
import type { Sponsor } from "~/lib/firebase/types";
import type { SponsorScope } from "~/lib/overlay/sponsors";

/** The sponsors of a club or of a tournament, whose logos the streams of their matches show. */
export default function SponsorsScreen() {
  const { scope, id } = useLocalSearchParams<{ scope: SponsorScope; id: string }>();
  return (
    <Detail query={useSponsors(scope, id)} what={scope === "club" ? "club" : "tournament"} icon={Handshake}>
      {(list) => (list === "refused" ? <Refused title={scope === "club" ? "Only its admins can change a club's sponsors" : "Only its organisers can change a tournament's sponsors"} /> : <Sponsors list={list} scope={scope} id={id} />)}
    </Detail>
  );
}

function Sponsors({ list, scope, id }: { list: Sponsor[]; scope: SponsorScope; id: string }) {
  const [view, setView] = useState<SponsorView>({ at: "add" });
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const show = (next: SponsorView) => { setView(next); setOpen(true); };
  const add = async () => {
    // One that was begun is still there, with what was typed.
    if (!isBegun(id)) {
      setOpening(true);
      const cut = await chooseLogo();
      setOpening(false);
      if (!cut) return;
      begin(id, cut, list);
    }
    show({ at: "add" });
  };
  const of = { list, scope, id, onView: setView, onClose: () => setOpen(false) };
  return (
    <>
      <T c="muted">{scope === "club"
        ? "Their logos take turns in the corner of your live streams. A tournament with sponsors of its own shows those instead."
        : "Their logos take turns in the corner of this tournament's live streams. With none here, those of the club are shown."}</T>
      {list.length ? (
        <List>
          {list.map((s, i) => <Row key={s.id} lead={<Logo url={s.logo_url} on="light" width={64} height={40} />} title={s.name} note={whereShown(list, i)} onPress={() => show({ at: "one", sponsor: s })} />)}
        </List>
      ) : <Empty icon={Handshake} title="No sponsors yet" note="All you need is a picture of the logo on this phone." />}
      {list.length < MOST_SPONSORS ? <Button testID="new-sponsor" wide look={list.length ? "soft" : "primary"} icon={Plus} label="Add a sponsor" busy={opening} onPress={() => void add()} /> : <T c="muted" center>{`There is room for ${MOST_SPONSORS} sponsors.`}</T>}
      <Sheet
        open={open}
        onClose={of.onClose}
        title={view.at === "add" ? "Add a sponsor" : view.at === "one" ? view.sponsor.name : `Remove ${view.sponsor.name}?`}
        note={view.at === "drop" ? "Its logo is deleted. You can add it again." : null}
      >
        {view.at === "add" ? <AddSponsor {...of} /> : view.at === "one" ? <OneSponsor {...of} sponsor={view.sponsor} /> : <DropSponsor {...of} sponsor={view.sponsor} />}
      </Sheet>
    </>
  );
}
