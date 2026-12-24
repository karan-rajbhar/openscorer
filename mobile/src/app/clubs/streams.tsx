import { useLocalSearchParams } from "expo-router";
import { Plus, Video } from "lucide-react-native";
import { useState } from "react";
import { useGroundLinks, type GroundLinks } from "@/data/streams";
import { DropGround, NewGround, OneGround, PickMatch, RenameGround, type GroundView } from "@/streams/ground-views";
import { whatIsOn } from "@/streams/links";
import { Refused } from "@/streams/refused";
import { Button } from "@/ui/button";
import { Detail } from "@/ui/detail";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { Empty } from "@/ui/states";
import { T } from "@/ui/text";

/** The links of a club's grounds: each stays in a streaming app for good, and shows the match that is put on it. */
export default function ClubStreams() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Detail query={useGroundLinks("club", id)} what="club" icon={Video}>
      {(d) => (d === "refused" ? <Refused title="Only its admins can change a club's live streams" /> : <Links {...d} clubId={id} />)}
    </Detail>
  );
}

function Links({ links, matches, clubId }: GroundLinks & { clubId: string }) {
  const [view, setView] = useState<GroundView>({ at: "new" });
  const [open, setOpen] = useState(false);
  const show = (next: GroundView) => { setView(next); setOpen(true); };
  // As it is now, once a match is off it.
  const link = view.at === "new" ? null : (links.find((l) => l.id === view.link.id) ?? view.link);
  const of = { links, matches, onView: setView, onClose: () => setOpen(false) };
  return (
    <>
      <T c="muted">One link for each ground. Put it into your streaming app once, and it shows the match that is on it.</T>
      {links.length ? (
        <List>{links.map((l) => <Row key={l.id} icon={Video} title={l.name} note={whatIsOn(l, matches)} onPress={() => show({ at: "one", link: l })} />)}</List>
      ) : <Empty icon={Video} title="No links yet" note="Without one, every match has a link of its own." />}
      <Button testID="new-ground" wide look={links.length ? "soft" : "primary"} icon={Plus} label="Add a link" onPress={() => show({ at: "new" })} />
      <Sheet
        open={open}
        onClose={of.onClose}
        title={view.at === "new" ? "Add a link" : view.at === "rename" ? "Rename the link" : view.at === "drop" ? `Delete ${view.link.name}?` : view.at === "pick" ? `Show on ${view.link.name}` : (link?.name ?? "")}
        note={view.at === "new" ? "Name it after the ground, or the camera." : view.at === "drop" ? "A stream that uses this link loses its score for good. The video goes on." : view.at === "pick" ? "The matches of the club that are on, and the next ones" : null}
      >
        {!link ? <NewGround clubId={clubId} first={!links.length} onMade={(made) => setView({ at: "one", link: made })} /> : view.at === "rename" ? <RenameGround {...of} link={link} /> : view.at === "drop" ? <DropGround {...of} link={link} /> : view.at === "pick" ? <PickMatch {...of} clubId={clubId} link={link} /> : <OneGround {...of} link={link} />}
      </Sheet>
    </>
  );
}
