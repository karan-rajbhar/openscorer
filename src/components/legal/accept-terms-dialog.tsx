import { Button } from "~/components/ds/button";
import { ListCard, ListRow } from "~/components/ds/list";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { ASK } from "~/lib/legal/words";

/** The question itself, with both texts to read first. */
export function AcceptTermsDialog({
  open,
  onAccept,
  onClose,
}: {
  open: boolean;
  onAccept: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(on) => {
        if (!on) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{ASK.title}</DialogTitle>
          <DialogDescription>{ASK.note}</DialogDescription>
        </DialogHeader>
        <ListCard>
          {ASK.read.map(({ to, title, note }) => (
            <ListRow key={to} href={to} title={title} subtitle={note} />
          ))}
        </ListCard>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {ASK.no("under More")}
        </p>
        <DialogFooter>
          <Button onClick={onAccept}>{ASK.yes}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
