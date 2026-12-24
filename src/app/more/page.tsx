"use client";

import {
  AboutSection,
  AccountCard,
  CreateSection,
  InvitesSection,
  PlacesSection,
  SettingsSection,
} from "~/components/layout/account-sections";
import { PageContainer, PageHeader } from "~/components/layout/page";
import { ReportsRow } from "~/components/reports/reports-row";
import { useAuth } from "~/lib/auth";
import { cn } from "~/lib/utils";

/**
 * The last tab: a real page, so Back, reload and sharing work. It holds what
 * has no tab (Teams, Players, the account) and repeats no tab. On tablets and
 * desktop the sidebar and the header's menus hold most of it, and the
 * account's menu leads here for the rest.
 */
export default function MorePage() {
  const { user } = useAuth();
  return (
    // Who you are and where to go; beside it on a laptop, the settings.
    <PageContainer className="max-w-3xl lg:max-w-5xl">
      <PageHeader title="More" search />
      <div
        className={cn(
          "space-y-6 sm:space-y-8",
          user && "lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0",
        )}
      >
        <div className="space-y-6 sm:space-y-8">
          <AccountCard />
          <ReportsRow />
          <PlacesSection />
          {user && <CreateSection />}
        </div>
        <div className="space-y-6 sm:space-y-8">
          {user && <InvitesSection />}
          <SettingsSection />
          <AboutSection />
        </div>
      </div>
    </PageContainer>
  );
}
