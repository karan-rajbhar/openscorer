import { LegalPage } from "~/components/legal/legal-page";
import { CONTACT } from "~/lib/legal/contact";

export const metadata = { title: CONTACT.title, description: CONTACT.lead };

export default function ContactPage() {
  return <LegalPage text={CONTACT} />;
}
