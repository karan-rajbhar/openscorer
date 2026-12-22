"use client";

import Link from "next/link";

import { useEffect, useRef, useState, type FormEvent } from "react";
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
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import {
  BATTING_HANDS,
  BOWLING_STYLES,
  PLAYING_ROLES,
} from "~/lib/player-profile";
import { cn } from "~/lib/utils";

/** A phone at a ground gets this long before it is told to try again. */
const SEND_TIMEOUT_MS = 15_000;
const COULD_NOT_SEND = "Could not send your registration. Try again.";
/** The answers whose words are written for the person registering. */
const WORDED = new Set([400, 409, 429]);
/** The select's "Not sure": its items cannot have an empty value. */
const NOT_SURE = "not_sure";

const withNotSure = (options: readonly (readonly [string, string])[]) => [
  { value: "", label: "Not sure" },
  ...options.map(([value, label]) => ({ value, label })),
];
const ROLE_CHOICES = withNotSure(PLAYING_ROLES);
const HAND_CHOICES = withNotSure(BATTING_HANDS);

const EMPTY = {
  name: "",
  role: "",
  batting_hand: "",
  bowling_style: "",
  note: "",
  /** The honeypot: no person sees or reaches it. */
  website: "",
};
type Values = typeof EMPTY;

type Outcome = { ok: true } | { ok: false; message: string };

/** What the route takes: a choice left at "Not sure" is not sent. */
function registrationBody(auctionId: string, values: Values) {
  return {
    auctionId,
    name: values.name.trim(),
    role: values.role || undefined,
    batting_hand: values.batting_hand || undefined,
    bowling_style: values.bowling_style || undefined,
    note: values.note.trim() || undefined,
    website: values.website,
  };
}

/** Why the route said no, in its words when they are meant for people. */
async function refusalOf(res: Response): Promise<string> {
  if (!WORDED.has(res.status)) return COULD_NOT_SEND;
  const answer = (await res.json().catch(() => null)) as {
    error?: { message?: unknown };
  } | null;
  const message = answer?.error?.message;
  return typeof message === "string" && message ? message : COULD_NOT_SEND;
}

/**
 * Posts to the stable route (never a server action: the form works signed
 * out and across deploys). No answer in time counts as not sent.
 */
async function sendRegistration(
  auctionId: string,
  values: Values,
): Promise<Outcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetch("/api/auction/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(registrationBody(auctionId, values)),
      signal: controller.signal,
    });
    if (res.ok) return { ok: true };
    return { ok: false, message: await refusalOf(res) };
  } catch {
    return { ok: false, message: NETWORK_ERROR_MESSAGE };
  } finally {
    clearTimeout(timer);
  }
}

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

type SetValue = (field: keyof Values, value: string) => void;

/** How the player plays: each answer starts at "Not sure". */
function HowYouPlay({ values, set }: { values: Values; set: SetValue }) {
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
  const [values, setValues] = useState<Values>(EMPTY);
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
    const name = values.name.trim();
    if (name.length < 2) {
      setNameError("Enter your name");
      nameField.current?.focus();
      return;
    }
    setSending(true);
    const outcome = await sendRegistration(auctionId, values);
    setSending(false);
    if (outcome.ok) {
      setValues(EMPTY);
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
