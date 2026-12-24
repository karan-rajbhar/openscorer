import { LegalPage } from "~/components/legal/legal-page";
import { TERMS } from "~/lib/legal/terms";

export const metadata = { title: TERMS.title, description: TERMS.lead };

export default function TermsPage() {
  return <LegalPage text={TERMS} />;
}
