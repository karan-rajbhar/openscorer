"use client";

import Link from "next/link";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  NO_REGISTRATION,
  sendRegistration,
  type RegistrationValues,
} from "~/components/auction/send-registration";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import {
  ChoiceGroup,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "~/components/ds/field";
import { withoutContact } from "~/lib/auction/names";
import {
  BATTING_HANDS,
  BOWLING_STYLES,
  PLAYING_ROLES,
} from "~/lib/player-profile";
import { cn } from "~/lib/utils";

/** The select's "Not sure": its items cannot have an empty value. */
const NOT_SURE = "not_sure";

const withNotSure = (options: readonly (readonly [string, string])[]) => [
  { value: "", label: "Not sure" },
  ...options.map(([value, label]) => ({ value, label })),
];
const ROLE_CHOICES = withNotSure(PLAYING_ROLES);
const HAND_CHOICES = withNotSure(BATTING_HANDS);

/** What follows a registration: it was sent, and who decides. */
function Sent({
  name,
  tournamentName,
  boardHref,
  onAgain,
}: {
  name: string;
  tournamentName: string;
  /** The auction's public board, to follow it on the day. */
  boardHref: string;
  onAgain: () => void;
}) {
  const message = useRef<HTMLParagraphElement>(null);
  // The form it replaces held the focus: say what happened instead.
  useEffect(() => message.current?.focus(), []);
  return (
    <div className={cn(cardSurface, "space-y-4 p-5 text-center sm:p-6")}>
      <div className="space-y-1">
        <p
          ref={message}
          tabIndex={-1}
          role="status"
          className="text-balance text-base font-semibold text-foreground focus:outline-hidden"
        >
          Sent. {tournamentName}&apos;s organisers will add you to the player
          list.
        </p>
        <p className="text-sm text-muted-foreground">Name sent: {name}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button asChild>
          <Link href={boardHref}>Follow the auction</Link>
        </Button>
        <Button type="button" variant="soft" onClick={onAgain}>
          Register someone else
        </Button>
      </div>
    </div>
  );
}

type SetValue = (field: keyof RegistrationValues, value: string) => void;

/** How the player plays: each answer starts at "Not sure". */
function HowYouPlay({
  values,
  set,
}: {
  values: RegistrationValues;
  set: SetValue;
}) {
  return (
    <>
      <ChoiceGroup
        legend="Playing role"
        name="role"
        options={ROLE_CHOICES}
        value={values.role}
        onChange={(value) => set("role", value)}
      />
      <ChoiceGroup
        legend="Batting hand"
        name="batting_hand"
        options={HAND_CHOICES}
        value={values.batting_hand}
        onChange={(value) => set("batting_hand", value)}
      />
      <Field label="Bowling style">
        {(control) => (
          <Select
            value={values.bowling_style || NOT_SURE}
            onValueChange={(value) =>
              set("bowling_style", value === NOT_SURE ? "" : value)
            }
          >
            <SelectTrigger {...control}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NOT_SURE}>Not sure</SelectItem>
              {BOWLING_STYLES.map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
    </>
  );
}

/**
 * The honeypot: off the screen, out of the tab order and hidden from
 * screen readers, so only a script fills it. The route then answers as if
 * it had taken the registration and stores nothing.
 */
function Honeypot({ value, set }: { value: string; set: SetValue }) {
  return (
    <div
      aria-hidden="true"
      className="absolute left-[-9999px] h-px w-px overflow-hidden"
    >
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={value}
        onChange={(e) => set("website", e.target.value)}
      />
    </div>
  );
}

/** What becomes of a registration, and that nothing else is asked for. */
function WhatHappens({ tournamentName }: { tournamentName: string }) {
  return (
    <p className="text-pretty text-sm text-muted-foreground">
      Put your name forward for the player auction. The organisers of{" "}
      {tournamentName} see what you enter here and add you to the auction&apos;s
      player list. Nothing else is collected: no phone number, no email and no
      account.
    </p>
  );
}

/** The form's state: what is typed, what went wrong, and sending it. */
function useRegistration(auctionId: string) {
  const [values, setValues] = useState(NO_REGISTRATION);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentName, setSentName] = useState<string | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);
  const startAgain = useRef(false);

  // The form shows before its code has arrived (a slow phone, opened from
  // a group chat): what was typed by then is taken over, not wiped by the
  // first redraw from empty values.
  useEffect(() => {
    const name = nameField.current?.value ?? "";
    const note = noteField.current?.value ?? "";
    if (name || note) setValues((current) => ({ ...current, name, note }));
  }, []);

  // Back from the confirmation: start at the name.
  useEffect(() => {
    if (sentName === null && startAgain.current) {
      startAgain.current = false;
      nameField.current?.focus();
    }
  }, [sentName]);

  const set: SetValue = (field, value) => {
    setValues((current) => ({ ...current, [field]: value }));
    if (field === "name") setNameError(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    setError(null);
    const name = withoutContact(values.name);
    if (name.length < 2) {
      setNameError("Enter your name");
      nameField.current?.focus();
      return;
    }
    setSending(true);
    const outcome = await sendRegistration(auctionId, values);
    setSending(false);
    if (outcome.ok) {
      setValues(NO_REGISTRATION);
      setSentName(name);
    } else {
      // What was typed stays, for the next try.
      setError(outcome.message);
    }
  };

  const again = () => {
    startAgain.current = true;
    setSentName(null);
  };

  return {
    values,
    set,
    nameError,
    error,
    sending,
    sentName,
    nameField,
    noteField,
    submit,
    again,
  };
}

/**
 * The public registration form for a tournament's auction. It asks for a
 * name and, if the player knows them, how they play; nothing here makes an
 * account or a player: an organiser decides.
 */
export function RegisterForm({
  auctionId,
  tournamentName,
  nameMax,
  noteMax,
}: {
  auctionId: string;
  tournamentName: string;
  /** The longest name and note the route takes. */
  nameMax: number;
  noteMax: number;
}) {
  const form = useRegistration(auctionId);
  const { values, set } = form;

  if (form.sentName !== null) {
    return (
      <Sent
        name={form.sentName}
        tournamentName={tournamentName}
        boardHref={`/tournaments/${auctionId}/auction`}
        onAgain={form.again}
      />
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.submit(event)}
      aria-label="Register for the auction"
      className={cn(cardSurface, "space-y-5 p-4 sm:p-6")}
    >
      <WhatHappens tournamentName={tournamentName} />
      <Field
        label="Your name"
        error={form.nameError && <span role="alert">{form.nameError}</span>}
      >
        {(control) => (
          <Input
            {...control}
            ref={form.nameField}
            name="name"
            required
            autoComplete="name"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            maxLength={nameMax}
            value={values.name}
            onChange={(e) => set("name", e.target.value)}
          />
        )}
      </Field>
      <HowYouPlay values={values} set={set} />
      <Field label="Note" optional hint="For example, which days you can play.">
        {(control) => (
          <Textarea
            {...control}
            ref={form.noteField}
            name="note"
            rows={3}
            maxLength={noteMax}
            value={values.note}
            onChange={(e) => set("note", e.target.value)}
          />
        )}
      </Field>
      <Honeypot value={values.website} set={set} />
      {form.error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {form.error}
        </p>
      )}
      <Button type="submit" loading={form.sending} className="w-full sm:w-auto">
        Register
      </Button>
    </form>
  );
}
