import { ChevronDown } from "lucide-react-native";
import { useRef, useState, type ComponentProps } from "react";
import { callAction } from "@/bridge/call-action";
import type { Club } from "@/data/club";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Field, type FieldRef } from "@/ui/field";
import { List, SwitchRow } from "@/ui/list";
import { updateClub, updateClubSocialLinks } from "~/app/clubs/actions";
import type { setClubVisibility } from "~/app/clubs/club-viewer";
import { deriveShortName } from "~/lib/utils";
import { CLUB_KINDS, clubChanges, clubFields, clubFormOf, clubProblems, clubSocials, type ClubForm } from "./club";

const setVisibility = callAction("clubs", "setClubVisibility") as typeof setClubVisibility;

export function formDataOf(fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

/** What is typed about a club, new or there already. Without a club its short name follows its name. */
export function useClubForm(club?: Club) {
  const before = clubFormOf(club);
  // Only what was changed here: all of it is saved, and the rest must be as
  // it is by then, not as it was when the page opened.
  const [typed, setTyped] = useState<Partial<ClubForm>>({});
  const now: ClubForm = { ...before, ...typed };
  if (!club && typed.short === undefined) now.short = deriveShortName(now.name);
  const changes = clubChanges(before, now);
  return {
    before,
    now,
    set: <K extends keyof ClubForm>(key: K) => (value: ClubForm[K]) => setTyped((v) => ({ ...v, [key]: value })),
    problems: clubProblems(now, new Date().getFullYear()),
    changed: changes.fields || changes.socials || changes.open,
    changes,
  };
}

export type ClubFormState = ReturnType<typeof useClubForm>;

/** Saves what the server keeps apart, one after the other; what could not be saved, or null. */
export async function saveClub(id: string, { now, changes }: Pick<ClubFormState, "now" | "changes">, links: Record<string, string> | null): Promise<string | null> {
  if (changes.fields) {
    const { error } = await updateClub(id, formDataOf(clubFields(now)));
    if (error) return error;
  }
  if (changes.socials) {
    const { error } = await updateClubSocialLinks(id, clubSocials(now, links));
    if (error) return error;
  }
  return changes.open ? (await setVisibility(id, now.open)).error : null;
}

type Of = Exclude<keyof ClubForm, "open">;
interface LineProps extends Omit<ComponentProps<typeof Field>, "ref"> {
  form: ClubFormState;
  of: Of;
  /** The keyboard goes on to this one. */
  next?: Of;
  keep: (of: Of, field: FieldRef | null) => void;
  goTo: (of: Of) => void;
}

function Line({ form, of, next, keep, goTo, ...field }: LineProps) {
  return (
    <Field
      ref={(f) => keep(of, f)}
      testID={`club-${of}`}
      value={form.now[of]}
      onChangeText={form.set(of)}
      error={form.problems[of]}
      autoCorrect={false}
      autoComplete="off"
      returnKeyType={next ? "next" : "done"}
      submitBehavior={next ? "submit" : undefined}
      onSubmitEditing={next && (() => goTo(next))}
      {...field}
    />
  );
}

/** `more`: with all there is to say; else a button for the rest. */
export function ClubFields({ form, more: open = false, focus = false }: { form: ClubFormState; more?: boolean; focus?: boolean }) {
  const [more, setMore] = useState(open);
  const fields = useRef<Partial<Record<Of, FieldRef | null>>>({});
  const { now, set } = form;
  const line = {
    form,
    keep: (of: Of, field: FieldRef | null) => { fields.current[of] = field; },
    goTo: (of: Of) => fields.current[of]?.focus(),
  };
  return (
    <>
      <Line {...line} of="name" next="short" label="Name" maxLength={100} autoFocus={focus} autoCapitalize="words" />
      <Line {...line} of="short" next="place" label="Short name" maxLength={10} autoCapitalize="characters" hint="For its crest, until there is a picture" />
      <Line {...line} of="place" label="Place" maxLength={120} placeholder="Ground or town" autoCapitalize="words" />
      {more ? (
        <>
          <Line {...line} of="about" label="About the club" maxLength={2000} multiline textAlignVertical="top" autoCorrect returnKeyType="default" style={{ minHeight: 96 }} />
          <Choices label="Kind of club" items={CLUB_KINDS} value={now.kind} onChange={(v) => set("kind")(v || now.kind)} />
          {/* The number pads of an iPhone have no key to go on with. */}
          <Line {...line} of="founded" label="Founded" maxLength={4} placeholder="1998" keyboardType="number-pad" />
          <Line {...line} of="phone" label="Phone" maxLength={30} placeholder="+91 98765 43210" keyboardType="phone-pad" hint="With the country in front, WhatsApp works from abroad too" />
          <Line {...line} of="email" next="website" label="Email" maxLength={200} keyboardType="email-address" autoCapitalize="none" />
          <Line {...line} of="website" next="instagram" label="Website" maxLength={300} keyboardType="url" autoCapitalize="none" />
          <Line {...line} of="instagram" next="youtube" label="Instagram" maxLength={300} placeholder="@name or a link" autoCapitalize="none" />
          <Line {...line} of="youtube" next="twitter" label="YouTube" maxLength={300} placeholder="@name or a link" autoCapitalize="none" />
          <Line {...line} of="twitter" label="X" maxLength={300} placeholder="@name or a link" autoCapitalize="none" />
          <List><SwitchRow testID="club-open" title="Everybody can see it" note="Off: only its members, who come by invitation" on={now.open} onToggle={() => set("open")(!now.open)} /></List>
        </>
      ) : <Button testID="club-more" look="ghost" icon={ChevronDown} label="More" accessibilityHint="Contact, links, and who sees it" onPress={() => setMore(true)} />}
    </>
  );
}
