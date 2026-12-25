import Link from "next/link";
import { BY_CONTINUING, piecesOf } from "~/lib/legal/text";

const look =
  "rounded-xs text-link underline underline-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

/** Words with their links, as `~/lib/legal` writes them: to a page of ours, a mail, a call, or another site. */
export function WithLinks({ text }: { text: string }) {
  return piecesOf(text).map((piece, i) => {
    if (typeof piece === "string") return piece;
    const { words, to } = piece;
    return to.startsWith("/") ? (
      <Link key={i} href={to} prefetch={false} className={look}>
        {words}
      </Link>
    ) : (
      <a
        key={i}
        href={to}
        className={look}
        {...(to.startsWith("https:") && {
          target: "_blank",
          rel: "noopener noreferrer",
        })}
      >
        {words}
      </a>
    );
  });
}

/** Under each "Continue with Google": signing in there counts as a yes. */
export const ByContinuing = () => (
  <p className="text-pretty text-center text-xs text-muted-foreground">
    <WithLinks text={BY_CONTINUING} />
  </p>
);
