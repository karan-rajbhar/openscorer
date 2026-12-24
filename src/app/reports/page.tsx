import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PageContainer, PageHeader } from "~/components/layout/page";
import { ReportsList } from "~/components/reports/reports-list";
import { readReports } from "./actions";

export const dynamic = "force-dynamic";

/** Read once, for the page and its title. */
const load = cache(readReports);

/** For who does not read them there is no such page, and it has no name. */
export async function generateMetadata(): Promise<Metadata> {
  return (await load()).data ? { title: "Reports" } : {};
}

// No `loading.tsx` beside it: that would be there for everybody.
export default async function ReportsPage() {
  const { data, error } = await load();
  if (error) throw new Error(error);
  if (!data) notFound();
  return (
    <PageContainer size="narrow">
      <PageHeader
        back={{ href: "/more", label: "Back to More" }}
        title="Reports"
        description="Nobody is told who reported something, or what you do about it."
      />
      <ReportsList given={data} />
    </PageContainer>
  );
}
