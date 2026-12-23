import type * as React from "react";
import { Avatar, TeamCrest } from "~/components/ds/avatar";
import { AvatarPhoto } from "~/components/ds/avatar-photo";
import { FadingRow } from "~/components/ds/fading-row";
import type { TeamRef } from "~/components/ds/score";
import { cn } from "~/lib/utils";

/**
 * Profile header, after Scoreline's player page: given names light, family
 * name large, role under it, team in a white pill, photo or initials on the
 * right. Given the width it is one low row, as `ProfileHeader`: photo, name
 * on one line, actions at the end. Transparent: put it on a ScreenWash.
 * `actions` are for tablets up: a phone has them in its `ScreenBar`, so the
 * tabs start high. `children` (the player's teams) go under it all.
 */
export function PlayerHeader({
  name,
  role,
  detail,
  privateNote,
  team,
  photoUrl,
  actions,
  className,
  children,
}: {
  name: string;
  /** "Batter", "All-rounder". */
  role?: string;
  /** "Right-hand bat · Right-arm off break". */
  detail?: string;
  /** A line only the player gets: their own email. */
  privateNote?: string;
  team?: TeamRef;
  photoUrl?: string | null;
  actions?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  const words = name.trim().split(/\s+/);
  const family = words.length > 1 ? words.at(-1) : name;
  const given = words.length > 1 ? words.slice(0, -1).join(" ") : null;
  return (
    <section className={cn("@container/profile", className)}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 @4xl/profile:grid-cols-[auto_minmax(0,1fr)_auto] @4xl/profile:gap-x-5 @4xl/profile:gap-y-2">
        <div className="min-w-0 @4xl/profile:col-start-2">
          <h1 className="text-balance leading-none @4xl/profile:text-[1.75rem] @4xl/profile:leading-tight">
            {given && (
              <span className="block text-xl font-normal text-foreground @4xl/profile:inline @4xl/profile:text-[length:inherit]">
                {given}{" "}
              </span>
            )}
            <span className="mt-1 block text-[2.5rem] font-semibold leading-none tracking-tight text-foreground @4xl/profile:inline @4xl/profile:text-[length:inherit] @4xl/profile:leading-[inherit]">
              {family}
            </span>
          </h1>
          <div className="@4xl/profile:flex @4xl/profile:flex-wrap @4xl/profile:items-baseline @4xl/profile:gap-x-3 @4xl/profile:*:mt-1">
            {role && (
              <p className="mt-3 text-sm font-medium text-foreground">{role}</p>
            )}
            {detail && (
              <p className={cn("text-sm text-muted-foreground", !role && "mt-3")}>
                {detail}
              </p>
            )}
            {privateNote && (
              <p className="mt-1 text-xs text-muted-foreground wrap-anywhere">
                {privateNote}
              </p>
            )}
          </div>
          {team && (
            <span className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-card py-1 pl-1 pr-3 text-sm font-medium text-foreground shadow-soft @4xl/profile:mt-2">
              <TeamCrest {...team} size="xs" />
              <span className="truncate">{team.name}</span>
            </span>
          )}
        </div>
        <Avatar
          name={name}
          src={photoUrl}
          size="xl"
          className="ring-4 ring-card sm:h-24 sm:w-24 sm:text-2xl @4xl/profile:col-start-1 @4xl/profile:row-span-2 @4xl/profile:row-start-1"
        />
        {actions && (
          <div className="col-span-2 flex flex-wrap gap-2 max-md:hidden @4xl/profile:col-span-1 @4xl/profile:col-start-3 @4xl/profile:row-span-2 @4xl/profile:row-start-1 @4xl/profile:max-w-lg @4xl/profile:justify-end">
            {actions}
          </div>
        )}
        {children && (
          <div className="col-span-2 min-w-0 @4xl/profile:col-span-1 @4xl/profile:col-start-2">
            {children}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * The same header for a team, club or tournament: labels on top (type,
 * season), the name large, a line of description and contact details, the
 * crest on the right, actions under it (tablets up: a phone has them in its
 * `ScreenBar`, so the tabs start high). Given the width it is one low row:
 * crest, name with its labels beside it, actions at the end; stacked, it
 * pushed the tabs to two thirds of a laptop's screen. Transparent: put it on
 * the wash.
 */
export function ProfileHeader({
  name,
  crest,
  labels,
  description,
  meta,
  actions,
  bannerUrl,
  className,
}: {
  name: string;
  /** TeamCrest (size "xl") or a logo. */
  crest?: React.ReactNode;
  labels?: React.ReactNode;
  description?: React.ReactNode;
  /** MetaItems and links. */
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  /** A wide picture above the header. */
  bannerUrl?: string | null;
  className?: string;
}) {
  return (
    <section className={cn("@container/profile space-y-4", className)}>
      {bannerUrl && (
        <AvatarPhoto
          src={bannerUrl}
          className="h-28 w-full rounded-panel object-cover shadow-soft sm:h-40"
          fallback={null}
        />
      )}
      {/* The crest stands beside both blocks of text; wide, the lower one
          runs on under the actions, so a description keeps to one line. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr] items-start gap-x-4 @4xl/profile:grid-cols-[auto_minmax(0,1fr)_auto] @4xl/profile:gap-x-5">
        <div className="col-start-1 row-start-1 min-w-0 @4xl/profile:col-start-2 @4xl/profile:flex @4xl/profile:flex-wrap @4xl/profile:items-center @4xl/profile:gap-x-3 @4xl/profile:gap-y-1.5 @4xl/profile:self-center">
          {/* One sideways line on phones, however many there are. */}
          {labels && (
            <FadingRow className="no-scrollbar flex gap-1.5 max-md:overflow-x-auto md:flex-wrap *:shrink-0 @4xl/profile:order-2">
              {labels}
            </FadingRow>
          )}
          <h1 className="mt-2 text-balance text-[1.75rem] font-semibold leading-tight tracking-tight text-foreground sm:text-[2.25rem] @4xl/profile:mt-0 @4xl/profile:text-[1.75rem] @4xl/profile:leading-tight">
            {name}
          </h1>
        </div>
        {crest && (
          <div className="col-start-2 row-span-2 row-start-1 shrink-0 @4xl/profile:col-start-1 @4xl/profile:self-center @4xl/profile:*:size-18!">
            {crest}
          </div>
        )}
        {(description || meta) && (
          <div className="col-start-1 row-start-2 min-w-0 @4xl/profile:col-span-2 @4xl/profile:col-start-2">
            {description && (
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground max-md:line-clamp-2 @4xl/profile:max-w-none">
                {description}
              </p>
            )}
            {meta && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground @4xl/profile:mt-1.5">
                {meta}
              </div>
            )}
          </div>
        )}
        {actions && (
          <div className="col-span-2 mt-4 flex flex-wrap gap-2 max-md:hidden @4xl/profile:col-span-1 @4xl/profile:col-start-3 @4xl/profile:row-start-1 @4xl/profile:mt-0 @4xl/profile:max-w-lg @4xl/profile:justify-end">
            {actions}
          </div>
        )}
      </div>
    </section>
  );
}
