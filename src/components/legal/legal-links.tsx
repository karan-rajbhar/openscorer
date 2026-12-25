import Link from "next/link";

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
      <Link href="/contact" prefetch={false} className={className}>
        Contact
      </Link>
    </>
  );
}
