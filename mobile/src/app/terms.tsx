import { LegalPage } from "@/legal/legal-page";
import { TERMS } from "~/lib/legal/terms";

export default function Terms() {
  return <LegalPage text={TERMS} />;
}
