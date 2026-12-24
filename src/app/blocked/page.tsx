import { redirect } from "next/navigation";
import { CloudOff } from "lucide-react";
import { BlockedList } from "~/components/blocks/blocked-list";
import { EmptyState } from "~/components/ds/empty-state";
import { PageContainer, PageHeader } from "~/components/layout/page";
import { BLOCKED_NOTE } from "~/lib/blocks/words";
import { createServerClient } from "~/lib/firebase/server";
import { getBlockedPeople } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "People you blocked" };

export default async function BlockedPage() {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  // `again`: see `proxy.ts`.
  if (!user) redirect("/auth/login?redirect=/blocked&again=1");

  const { data: people } = await getBlockedPeople();
  return (
    <PageContainer size="narrow">
      <PageHeader
        back={{ href: "/more", label: "Back to More" }}
        title="People you blocked"
        description={BLOCKED_NOTE}
      />
      {people ? (
        <BlockedList people={people} />
      ) : (
        <EmptyState
          icon={CloudOff}
          title="Could not load whom you blocked"
          description="Try again in a moment."
        />
      )}
    </PageContainer>
  );
}
