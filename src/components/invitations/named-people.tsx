"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { Chip } from "~/components/ds/chip";
import { SearchField } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import { PendingInvite } from "~/components/invitations/pending-invite";
import { InviteShare } from "~/components/invite-share";
import { useConfirm } from "~/components/ui/confirm-dialog";
import { CouldNotLoad } from "~/components/ui/could-not-load";
import { searchScorers, type MatchScorerUser } from "~/app/matches/mutations";
import { useAuth } from "~/lib/auth";
import type { InvitedToMatch } from "~/lib/firebase/rpc/access";
import { usePlayerSearch } from "~/lib/hooks/usePlayerSearch";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import type { FoundPlayer } from "~/lib/player-search";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Failed {
  error: string | null;
}

interface NamedPeopleProps {
  /** The match, or the tournament, they are named for. */
  of: string;
  role: "scorer" | "streamer";
  /** The server's, always the same object: another one reads the lists again. */
  actions: {
    list: (of: string) => Promise<Failed & { data: MatchScorerUser[] | null }>;
    invited: (of: string) => Promise<Failed & { data: InvitedToMatch[] | null }>;
    add: (of: string, userId: string) => Promise<Failed>;
    remove: (of: string, userId: string) => Promise<Failed>;
    invite: (
      email: string,
      of: string,
    ) => Promise<
      | { error: string }
      | { error?: undefined; message: string; shareEmail: string | null }
    >;
    takeBack: (invitationId: string, of: string) => Promise<Failed>;
  };
  /** What somebody can do from now on, after their name. */
  can: string;
  /** What somebody loses who is taken off. */
  loses: string;
  /** The message for somebody new. */
  message: (inviter: string | undefined, email: string) => string;
}

/** Those who can sign in, by name. */
async function peopleCalled(name: string) {
  const { data, error } = await searchScorers(name);
  if (error) throw new Error(error);
  const players = data.map(
    ({ id, full_name, username, avatar_url }): FoundPlayer => ({
      id,
      name: full_name,
      username,
      photo: avatar_url,
    }),
  );
  return { players, more: false };
}

/**
 * Who is named for something others run: a match's streamers, a tournament's
 * scorers. Somebody more by name, or by email with a sign-in link to share;
 * somebody taken off again; and who was invited and has not signed in yet.
 */
export function NamedPeople({
  of,
  role,
  actions,
  can,
  loses,
  message,
}: NamedPeopleProps) {
  const { user } = useAuth();
  const inviter =
    typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : undefined;
  const [ask, confirmDialog] = useConfirm();
  const [lists, setLists] = useState<
    { named: MatchScorerUser[]; invited: InvitedToMatch[] } | "failed" | null
  >(null);
  /** One more after each change: both lists are read again. */
  const [changes, setChanges] = useState(0);
  const load = () => setChanges((n) => n + 1);
  const [typed, setTyped] = useState("");
  /** The person or the email under way: one at a time. */
  const [sending, setSending] = useState<string | null>(null);
  const [shareText, setShareText] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([actions.list(of), actions.invited(of)])
      .then(([named, invited]) =>
        named.error || invited.error
          ? ("failed" as const)
          : { named: named.data ?? [], invited: invited.data ?? [] },
      )
      .catch(() => "failed" as const)
      .then((read) => {
        if (live) setLists(read);
      });
    return () => {
      live = false;
    };
  }, [actions, of, changes]);

  const text = typed.trim();
  const isEmail = EMAIL_PATTERN.test(text);
  const found = usePlayerSearch(
    text.length < 2 || isEmail ? "" : text,
    peopleCalled,
  );

  /** The answer, or null when it was not done: that is said, and what was typed stays. */
  const send = async <T extends { error?: string | null }>(
    about: string,
    answer: Promise<T>,
  ): Promise<T | null> => {
    setSending(about);
    try {
      const res = await answer;
      if (!res.error) return res;
      toast.error(res.error);
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setSending(null);
    }
    return null;
  };

  const add = async ({ id, name }: FoundPlayer) => {
    if (!(await send(id, actions.add(of, id)))) return;
    toast.success(`${name} ${can}`);
    setTyped("");
    load();
  };

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    setShareText(null);
    const res = await send(text, actions.invite(text, of));
    if (!res || res.error !== undefined) return;
    toast.success(res.message);
    if (res.shareEmail) setShareText(message(inviter, res.shareEmail));
    setTyped("");
    load();
  };

  const remove = async ({ id, full_name }: MatchScorerUser) => {
    const ok = await ask({
      title: `Remove ${full_name}?`,
      description: loses,
      cancelLabel: "Keep",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok || !(await send(id, actions.remove(of, id)))) return;
    toast.success(`Removed ${full_name} from ${role}s`);
    load();
  };

  const { named, invited } =
    lists === "failed" || !lists ? { named: [], invited: [] } : lists;

  return (
    <>
      {confirmDialog}
      {/* Beside the button the narrowest phones have no room for the words in the field. */}
      <form onSubmit={invite} className="flex gap-2 max-[359px]:flex-col">
        <label htmlFor={`${role}-search-input`} className="sr-only">
          Add {role} by name or email
        </label>
        <SearchField
          id={`${role}-search-input`}
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Name or email"
          className="min-w-0 flex-1"
          disabled={sending !== null}
        />
        <Button
          type="submit"
          variant="outline"
          disabled={!isEmail || sending !== null}
          loading={sending === text && isEmail}
          className="shrink-0"
        >
          Invite
        </Button>
      </form>

      {found.status === "searching" && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Searching players
        </p>
      )}
      {found.status === "failed" && (
        <CouldNotLoad what="players" onRetry={found.retry} />
      )}
      {found.status === "done" && found.players.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Nobody found. Enter their Google email to invite them.
        </p>
      )}
      {found.players.length > 0 && (
        <ListCard>
          {found.players.map((p) => (
            <ListRow
              key={p.id}
              leading={<Avatar name={p.name} src={p.photo} size="sm" />}
              title={p.name}
              subtitle={p.username ? `@${p.username}` : undefined}
              trailing={
                named.some((n) => n.id === p.id) ? (
                  <Chip>Added</Chip>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="soft"
                    disabled={sending !== null}
                    loading={sending === p.id}
                    onClick={() => void add(p)}
                    aria-label={`Add ${p.name} as a ${role}`}
                  >
                    Add
                  </Button>
                )
              }
            />
          ))}
        </ListCard>
      )}

      {shareText && (
        <InviteShare text={shareText} id={`${role}-invite-message`} />
      )}

      {lists === null ? (
        <div className="flex justify-center py-4 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        </div>
      ) : lists === "failed" ? (
        <CouldNotLoad what={`the ${role}s`} onRetry={load} />
      ) : (
        <ListCard>
          {named.map((p) => (
            <ListRow
              key={p.id}
              leading={<Avatar name={p.full_name} src={p.avatar_url} size="sm" />}
              title={p.full_name}
              trailing={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={sending !== null}
                  onClick={() => void remove(p)}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={`Remove ${p.full_name} from ${role}s`}
                  title={`Remove ${role}`}
                >
                  {sending === p.id ? (
                    <Loader2 className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 aria-hidden="true" />
                  )}
                </Button>
              }
            />
          ))}
          {named.length === 0 && (
            <p className="px-4 py-5 text-center text-sm text-muted-foreground">
              No {role}s yet.
            </p>
          )}
        </ListCard>
      )}

      {invited.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {invited.map((one) => (
            <PendingInvite
              key={one.id}
              invite={one}
              message={message(inviter, one.email)}
              withdraw={() => actions.takeBack(one.id, of)}
              onWithdrawn={() =>
                setLists({
                  named,
                  invited: invited.filter((other) => other.id !== one.id),
                })
              }
            />
          ))}
        </ul>
      )}
    </>
  );
}
