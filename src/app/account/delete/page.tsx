import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccountForm } from "~/components/account/delete-account-form";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { PageContainer, PageHeader } from "~/components/layout/page";
import { adminDataSource } from "~/lib/admin-data-source";
import { DELETE_ACCOUNT, DELETE_WORD } from "~/lib/delete-account-words";
import { runAlone } from "~/lib/firebase/rpc/delete-account";
import { createServerClient } from "~/lib/firebase/server";

export const metadata: Metadata = {
  title: DELETE_ACCOUNT.title,
  description:
    "How to delete your account for the OpenScorer app and openscorer.in, what goes and what stays.",
};

const HOW = [
  `Sign in with the Google account you use: on this page, or in the OpenScorer app under More, Settings, "${DELETE_ACCOUNT.title}".`,
  `Type "${DELETE_WORD}" and tap "${DELETE_ACCOUNT.button}". It is done at once.`,
];

function Part({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2 p-4 text-sm text-muted-foreground sm:p-5">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {children}
    </div>
  );
}

const Points = ({ points }: { points: string[][] }) => (
  <ul className="space-y-2">
    {points.map(([what, more]) => (
      <li key={what}>
        <span className="block font-medium text-foreground">{what}</span>
        {more}
      </li>
    ))}
  </ul>
);

/** Open to everybody: the app stores ask for an address that works without the app and without signing in. */
export default async function DeleteAccountPage() {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  return (
    <PageContainer size="form">
      <PageHeader
        back={{ href: "/more", label: "Back to More" }}
        title={DELETE_ACCOUNT.title}
        description={DELETE_ACCOUNT.lead}
      />
      <Card className="divide-y divide-border">
        <Part title="What goes">
          <Points points={DELETE_ACCOUNT.goes} />
        </Part>
        <Part title="What stays">
          <Points points={DELETE_ACCOUNT.stays} />
        </Part>
        {!user && (
          <Part title="How to delete it">
            <ol className="list-decimal space-y-2 pl-5">
              {HOW.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </Part>
        )}
      </Card>
      {user ? (
        <DeleteAccountForm
          email={user.email}
          alone={await runAlone(adminDataSource(), user.id).catch(() => null)}
        />
      ) : (
        <>
          <Button asChild className="w-full sm:w-auto">
            {/* `again`: see `proxy.ts`. */}
            <Link href="/auth/login?redirect=%2Faccount%2Fdelete&again=1">
              Sign in
            </Link>
          </Button>
          <p className="text-sm text-muted-foreground">{DELETE_ACCOUNT.help}</p>
        </>
      )}
    </PageContainer>
  );
}
