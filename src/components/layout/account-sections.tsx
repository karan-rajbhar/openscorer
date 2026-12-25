"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Ban,
  Download,
  FileText,
  LogOut,
  Mail,
  MonitorSmartphone,
  PlusCircle,
  Shield,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Avatar } from "~/components/ds/avatar";
import { ListCard, ListRow, SectionHeader } from "~/components/ds/list";
import { Segmented } from "~/components/ds/tabs";
import { InviteDialog } from "~/components/invite-dialog";
import { NotificationSettings } from "~/components/follow/push-settings";
import { useInstallApp } from "~/components/pwa/install-app";
import { Button } from "~/components/ui/button";
import { useAuth } from "~/lib/auth";
import { firebaseAppCheckSiteKey } from "~/lib/firebase/config";
import { useSignOut, useUsername } from "~/lib/hooks/useAccount";
import { OFFICER, SUPPORT_EMAIL } from "~/lib/legal/text";
import { useTheme, type Theme } from "~/lib/theme-provider";

const PLACES = [
  { href: "/teams", label: "Teams", icon: Users },
  { href: "/players", label: "Players", icon: UserCheck },
] as const;

const CREATE = [
  { href: "/matches/create", label: "New match", icon: PlusCircle },
  { href: "/teams/create", label: "New team", icon: Users },
  { href: "/tournaments/create", label: "New tournament", icon: Trophy },
  { href: "/clubs/create", label: "New club", icon: Shield },
] as const;

const THEMES: readonly { value: Theme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

function RowIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <Icon
      className="h-4.5 w-4.5 shrink-0 text-muted-foreground"
      aria-hidden="true"
    />
  );
}

/** Sign in, or who is signed in with a link to their profile. */
export function AccountCard() {
  const { user, loading } = useAuth();
  const username = useUsername();
  if (loading) return <div className="h-16" aria-hidden="true" />;
  if (!user) {
    return (
      <div className="rounded-2xl bg-primary-soft/60 p-4">
        <p className="text-sm font-semibold text-foreground">
          Score your club&apos;s matches
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Sign in with your Google account to start.
        </p>
        <Button asChild className="mt-3 w-full">
          <Link href="/auth/login">Sign in</Link>
        </Button>
      </div>
    );
  }
  const name = (user.user_metadata?.full_name as string | undefined) ?? "You";
  return (
    <ListCard>
      <ListRow
        href={`/players/${username ? `@${username}` : user.id}`}
        leading={
          <Avatar
            name={name}
            src={user.user_metadata?.avatar_url as string | undefined}
            size="md"
          />
        }
        title={name}
        subtitle={`${username ? `@${username} · ` : ""}My profile`}
      />
    </ListCard>
  );
}

/** Places with no tab of their own, for anyone. */
export function PlacesSection() {
  return (
    <ListCard>
      {PLACES.map(({ href, label, icon }) => (
        <ListRow
          key={href}
          href={href}
          leading={<RowIcon icon={icon} />}
          title={label}
        />
      ))}
    </ListCard>
  );
}

/** Everything a signed-in user can start. */
export function CreateSection() {
  return (
    <section className="space-y-3">
      <SectionHeader title="Create" />
      <ListCard>
        {CREATE.map(({ href, label, icon }) => (
          <ListRow
            key={href}
            href={href}
            leading={<RowIcon icon={icon} />}
            title={label}
          />
        ))}
      </ListCard>
    </section>
  );
}

/** Inviting people: the rows are named as the pages they open (N29). */
export function InvitesSection() {
  const [inviteOpen, setInviteOpen] = useState(false);
  return (
    <section className="space-y-3">
      <SectionHeader title="Invite people" />
      <ListCard>
        <ListRow
          onClick={() => setInviteOpen(true)}
          leading={<RowIcon icon={UserPlus} />}
          title="Invite someone"
        />
        <ListRow
          href="/invitations"
          leading={<RowIcon icon={Mail} />}
          title="Invites"
          subtitle="People you invited"
        />
      </ListCard>
      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </section>
  );
}

const noSubscribe = () => () => {};

/**
 * This device (install, notifications, theme), then whom one blocked and
 * Sign out when signed in (N29): what belongs to the phone in one card, in
 * the rows' look.
 */
export function SettingsSection() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const install = useInstallApp();
  const mounted = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const {
    signOut,
    signOutEverywhere,
    pending,
    dialog: signOutDialog,
  } = useSignOut();
  return (
    <section className="space-y-3">
      {signOutDialog}
      <SectionHeader title="This device" />
      <ListCard>
        {install && (
          <ListRow
            onClick={install}
            leading={<RowIcon icon={Download} />}
            title="Install app"
          />
        )}
        {user && <NotificationSettings />}
        <div className="space-y-2 px-4 py-3">
          <span className="block text-sm font-medium text-foreground">Theme</span>
          {/* The saved choice is known only on the device: render it after
              mount, or the server's "Light" stays selected on a dark page. */}
          {mounted ? (
            <Segmented
              label="Theme"
              options={THEMES}
              value={theme}
              onChange={setTheme}
              // Three even thirds (N29).
              className="flex w-full [&>button]:flex-1"
            />
          ) : (
            <div className="h-11 w-full rounded-full bg-muted" aria-hidden="true" />
          )}
        </div>
      </ListCard>
      {user && (
        <ListCard>
          <ListRow
            href="/blocked"
            leading={<RowIcon icon={Ban} />}
            title="People you blocked"
          />
          <ListRow
            onClick={() => void signOut()}
            disabled={pending}
            leading={<LogOut className="h-4.5 w-4.5 shrink-0 text-destructive" aria-hidden="true" />}
            title={<span className="text-destructive">Sign out</span>}
          />
          <ListRow
            onClick={() => void signOutEverywhere()}
            disabled={pending}
            leading={<RowIcon icon={MonitorSmartphone} />}
            title="Sign out on all devices"
            subtitle="If you lost a phone or used someone else's"
          />
        </ListCard>
      )}
      {firebaseAppCheckSiteKey && (
        <p className="text-xs text-muted-foreground">
          This site is protected by reCAPTCHA. The Google{" "}
          <a className="underline" href="https://policies.google.com/privacy">
            Privacy Policy
          </a>{" "}
          and{" "}
          <a className="underline" href="https://policies.google.com/terms">
            Terms of Service
          </a>{" "}
          apply.
        </p>
      )}
    </section>
  );
}

/** What we promise and what we ask, where to write, and, last and apart, the way out for good. */
export function AboutSection() {
  const { user } = useAuth();
  return (
    <section className="space-y-3">
      <SectionHeader title="About" />
      <ListCard>
        <ListRow
          href="/privacy"
          leading={<RowIcon icon={ShieldCheck} />}
          title="Privacy policy"
        />
        <ListRow
          href="/terms"
          leading={<RowIcon icon={FileText} />}
          title="Terms"
        />
        {/* The name and the address themselves: this is the one step from Home. */}
        <ListRow
          href="/contact"
          leading={<RowIcon icon={Mail} />}
          title="Contact and complaints"
          subtitle={
            <span className="whitespace-normal wrap-break-word">
              Grievance Officer: {OFFICER}, {SUPPORT_EMAIL}
            </span>
          }
        />
      </ListCard>
      {user && (
        <ListCard className="mt-8">
          <ListRow
            href="/account/delete"
            leading={
              <Trash2
                className="h-4.5 w-4.5 shrink-0 text-destructive"
                aria-hidden="true"
              />
            }
            title={
              <span className="text-destructive">Delete your account</span>
            }
            subtitle="At once, and for good"
          />
        </ListCard>
      )}
    </section>
  );
}
