"use client";

import { UserPlus, X } from "lucide-react";
import { Avatar } from "~/components/ds/avatar";
import { Button, type ButtonProps } from "~/components/ds/button";
import { Chip } from "~/components/ds/chip";
import { Field, Textarea } from "~/components/ds/field";
import { ListCard, ListRow, RowTick } from "~/components/ds/list";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { playersText } from "~/lib/auction/format";
import { MAX_PASTED_NAMES, twiceIn } from "~/lib/auction/names";
import {
  fullSaid,
  inSaid,
  lineSaid,
  listSaid,
  partSaid,
  twiceSaid,
  type Pasted,
} from "~/lib/auction/pasted";
import { foundPlayerHint } from "~/lib/player-search";
import { cn } from "~/lib/utils";
import { useAim } from "./use-aim";
import type { PastedList } from "./use-pasted-list";

const namesText = (n: number) => `${n} ${n === 1 ? "name" : "names"}`;

interface Step {
  list: PastedList;
  /** What is on its way in this dialog. */
  busy: string | null;
  /** Who is there already, by id. */
  there: ReadonlySet<string>;
  /** Around what a tap does: not for the second tap of a hasty finger. */
  goes: (go: () => void) => () => void;
}

/** The text, as it was copied. */
function TextStep({
  list,
  busy,
  goes,
  onBack,
}: Omit<Step, "there"> & { onBack: () => void }) {
  const count = list.names.length;
  const looks = busy === "look up";
  return (
    <>
      <DialogHeader>
        <DialogTitle>Paste a list of names</DialogTitle>
        <DialogDescription>
          As it goes round in a chat: numbers and dots fall away. Nobody goes in
          before you have seen who it is.
        </DialogDescription>
      </DialogHeader>
      <Field
        label="One name on each line"
        className="py-2"
        error={
          count > MAX_PASTED_NAMES
            ? `Paste up to ${MAX_PASTED_NAMES} names at a time`
            : undefined
        }
      >
        {(control) => (
          <Textarea
            {...control}
            rows={8}
            autoCorrect="off"
            autoCapitalize="words"
            spellCheck={false}
            readOnly={looks}
            value={list.text}
            onChange={(e) => list.setText(e.target.value)}
          />
        )}
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button
          loading={looks}
          disabled={busy !== null || count === 0 || count > MAX_PASTED_NAMES}
          onClick={goes(() => void list.check())}
        >
          {looks
            ? `Looking up ${list.lookedUp} of ${count}`
            : count === 0
              ? "Check the names"
              : `Check ${namesText(count)}`}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Who a name is that may be somebody known: every answer is a row. */
function WhoStep({
  list,
  asked,
  there,
  goes,
}: Omit<Step, "busy"> & { asked: Pasted }) {
  const icon = "mx-1.5 h-5 w-5 shrink-0";
  return (
    <>
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">
          Who is “{asked.name}”?
        </DialogTitle>
        <DialogDescription>
          {asked.why ?? "The same person twice splits their runs and wickets."}
        </DialogDescription>
      </DialogHeader>
      <ListCard role="group" aria-label={`Who is ${asked.name}`}>
        {asked.like.slice(0, 20).map((p) => (
          <ListRow
            key={p.id}
            onClick={goes(() => list.say(p))}
            leading={<Avatar name={p.name} src={p.photo} size="sm" />}
            title={p.name}
            subtitle={[
              there.has(p.id) ? `In ${list.place}` : null,
              foundPlayerHint(p),
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
        <ListRow
          onClick={goes(() => list.say("new"))}
          disabled={asked.looking}
          leading={
            <UserPlus className={`${icon} text-link`} aria-hidden="true" />
          }
          title="Somebody else"
          subtitle={
            asked.looking ? "Looking up the name" : "Added as a new player"
          }
        />
        <ListRow
          onClick={goes(() => list.say("out"))}
          leading={
            <X className={`${icon} text-muted-foreground`} aria-hidden="true" />
          }
          title="Leave them out"
        />
      </ListCard>
      <DialogFooter>
        <Button variant="outline" onClick={() => list.ask(null)}>
          Back to the list
        </Button>
      </DialogFooter>
    </>
  );
}

/** A name with what becomes of it. */
function NameRow({
  line,
  list,
  busy,
  goes,
}: Omit<Step, "there"> & { line: Pasted }) {
  const { name, as } = line;
  const asks = line.like.length > 0 || line.why !== null;
  const comes = as !== "out" && as !== "ask";
  return (
    <ListRow
      disabled={busy !== null}
      selected={comes}
      pressed={asks ? undefined : comes}
      onClick={goes(() => (asks ? list.ask(name) : list.turn(name)))}
      leading={<RowTick on={comes} />}
      title={typeof as === "object" ? as.name : name}
      // Why somebody was left out is a sentence: it wraps.
      subtitle={
        <span className="block whitespace-normal wrap-break-word">
          {lineSaid(line)}
        </span>
      }
      trailing={
        as === "ask" ? (
          <Chip tone="warning">Decide</Chip>
        ) : asks ? (
          <Chip>Change</Chip>
        ) : undefined
      }
    />
  );
}

/** The names, looked up: who comes in, who is left out, who is to decide. */
function ListStep({ list, busy, there, goes }: Step) {
  const { rest, coming, undecided } = list;
  const works = busy === "add list";
  const full =
    works || list.place === "the team" ? null : fullSaid(there.size, coming);
  const twice = twiceIn(list.text);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Who comes in?</DialogTitle>
        <DialogDescription>
          {listSaid(rest) || `Everybody on this list is in ${list.place}.`}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3 py-2">
        {list.inside.length > 0 && rest.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {inSaid(list.inside, list.place)}
          </p>
        )}
        {twice.length > 0 && (
          <p className="text-xs text-muted-foreground">{twiceSaid(twice)}</p>
        )}
        {rest.length > 0 && (
          <ListCard
            role="group"
            aria-label="Names on the list"
            className="max-h-[50dvh] overflow-y-auto overscroll-contain"
          >
            {rest.map((line) => (
              <NameRow
                key={line.name}
                line={line}
                list={list}
                busy={busy}
                goes={goes}
              />
            ))}
          </ListCard>
        )}
        <p
          role="status"
          className={cn(
            "text-sm empty:hidden",
            full ? "text-destructive" : "text-foreground",
          )}
        >
          {full ??
            (list.landed > 0 &&
              !works &&
              partSaid(list.landed, list.goal, coming + undecided.length))}
        </p>
      </div>
      <DialogFooter>
        <Button
          variant="outline"
          disabled={busy !== null}
          onClick={goes(list.change)}
        >
          Change the list
        </Button>
        {works ? (
          <Button loading>{`Adding ${list.landed} of ${list.goal}`}</Button>
        ) : undecided.length > 0 ? (
          <Button
            disabled={busy !== null}
            onClick={goes(() => list.ask(undecided[0]!.name))}
          >
            Decide {namesText(undecided.length)}
          </Button>
        ) : coming > 0 ? (
          <Button
            disabled={busy !== null || full !== null}
            onClick={goes(() => void list.add())}
          >
            Add {playersText(coming)}
          </Button>
        ) : (
          <Button disabled={busy !== null} onClick={goes(list.finish)}>
            Done
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

/**
 * The steps of a pasted list in the dialog that adds players: the text, who
 * comes in, and who is meant by a name that may be somebody's.
 */
export function PasteNames({
  list,
  busy,
  there,
  onBack,
}: Omit<Step, "goes"> & { onBack: () => void }) {
  const { asked } = list;
  // A question's answers stand where those of the next one will: the second
  // tap of a hasty finger must not answer that one.
  const aim = useAim(
    list.typing
      ? "the text"
      : asked
        ? `who is ${asked.name} of ${asked.like.length}`
        : "the list",
  );
  const goes = (go: () => void) => () => {
    if (aim.mayGo() === "go") go();
  };
  if (list.typing) {
    return <TextStep list={list} busy={busy} goes={goes} onBack={onBack} />;
  }
  if (asked) {
    return <WhoStep list={list} asked={asked} there={there} goes={goes} />;
  }
  return <ListStep list={list} busy={busy} there={there} goes={goes} />;
}

/** The way to a list, under a search with nothing typed in it. `waiting`: how many of its names are not in yet. */
export function PasteButton({
  waiting,
  ...props
}: { waiting: number } & Pick<
  ButtonProps,
  "className" | "disabled" | "onClick"
>) {
  return (
    <Button type="button" variant="outline" size="sm" {...props}>
      {waiting === 0
        ? "Paste a list of names"
        : waiting === 1
          ? "1 pasted name is waiting"
          : `${waiting} pasted names are waiting`}
    </Button>
  );
}
