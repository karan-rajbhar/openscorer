import {
  PageContainer,
  PageHeader,
  SectionHeader,
} from "~/components/layout/page";
import { LAST_CHANGED, type LegalText } from "~/lib/legal/text";
import { WithLinks } from "./with-links";

/** The terms or the privacy policy, to be read from top to bottom. */
export function LegalPage({ text }: { text: LegalText }) {
  return (
    <PageContainer size="narrow">
      <PageHeader
        title={text.title}
        description={text.lead}
        back={{ href: "/more", label: "Back to More" }}
      >
        <p className="mt-1 text-xs text-muted-foreground">
          Last changed on {LAST_CHANGED}
        </p>
      </PageHeader>
      {text.sections.map((section) => (
        <LegalSection key={section.title} {...section} />
      ))}
    </PageContainer>
  );
}

export function LegalSection({ title, body }: LegalText["sections"][number]) {
  return (
    <section className="space-y-3 text-pretty text-sm leading-relaxed text-foreground">
      <SectionHeader title={title} />
      {body.map((part, i) =>
        typeof part === "string" ? (
          <p key={i}>
            <WithLinks text={part} />
          </p>
        ) : (
          <ul
            key={i}
            className="list-disc space-y-1.5 pl-5 marker:text-muted-foreground"
          >
            {part.map((item) => (
              <li key={item}>
                <WithLinks text={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </section>
  );
}
