import type { Metadata } from "next";
import { readPlayerLink } from "~/app/players/claims";
import { JoinView } from "~/components/claims/join-view";
import { PageContainer } from "~/components/layout/page";
import { createServerClient } from "~/lib/firebase/server";
import { requestOrigin } from "~/lib/match-share-server";

export const dynamic = "force-dynamic";

const title = "Your matches";
const description = "The matches, runs and wickets you have on OpenScorer.";

/**
 * The same for every link, as it is for one person's eyes: nobody indexes
 * it (robots.txt lets a crawler in, or it would not see that), a chat's
 * preview names nobody, and where one goes from here is not told the
 * address (whoever has that can be the player).
 */
export const metadata: Metadata = {
  title,
  description,
  openGraph: { siteName: "OpenScorer", title, description },
  robots: { index: false, follow: false },
  referrer: "strict-origin",
};

/** A player's own link, which whoever runs their team sent them. */
export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const db = await createServerClient();
  const [{ data: session }, link, origin] = await Promise.all([
    db.auth.getUser(),
    readPlayerLink(token),
    requestOrigin(),
  ]);
  return (
    <PageContainer size="form">
      <JoinView
        token={token}
        url={`${origin}/join/${token}`}
        opened={link.data}
        error={link.error}
        viewer={session.user?.id ?? null}
      />
    </PageContainer>
  );
}
