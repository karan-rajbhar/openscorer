import Link from "next/link";
import { SUPPORT_EMAIL } from "~/lib/legal/text";

/** The small line at the bottom: of every page on a wide screen, of a visitor's Home on a phone. Seldom tapped, so nothing is fetched ahead. */
export function LegalLinks({ className }: { className: string }) {
  return (
    <>
      <Link href="/privacy" prefetch={false} className={className}>
        Privacy
      </Link>
      <Link href="/terms" prefetch={false} className={className}>
        Terms
      </Link>
      <a href={`mailto:${SUPPORT_EMAIL}`} className={className}>
        Contact
      </a>
    </>
  );
}
