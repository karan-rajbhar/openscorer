import { LegalPage } from "~/components/legal/legal-page";
import { PRIVACY } from "~/lib/legal/privacy";

export const metadata = { title: PRIVACY.title, description: PRIVACY.lead };

export default function PrivacyPage() {
  return <LegalPage text={PRIVACY} />;
}
