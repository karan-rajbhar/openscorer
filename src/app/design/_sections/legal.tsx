"use client";

import { useState } from "react";
import { Button } from "~/components/ds/button";
import { AcceptTermsDialog } from "~/components/legal/accept-terms-dialog";
import { LegalLinks } from "~/components/legal/legal-links";
import { LegalSection } from "~/components/legal/legal-page";
import { RulesCard } from "~/components/legal/rules-again";
import { ByContinuing } from "~/components/legal/with-links";
import { TERMS } from "~/lib/legal/terms";
import { Caption, Specimen } from "../_components/doc";

/** The rules and what happens to people's data: how it reads, and what leads there. */
export function LegalSpecimen() {
  const [asking, setAsking] = useState(false);
  return (
    <Specimen
      title="Terms and privacy"
      usage="Pages to read (/terms, /privacy): one narrow column, titles that answer a question, short paragraphs and lists. The words are data in src/lib/legal, drawn by the site and by the app."
      bodyClassName="grid gap-8 lg:grid-cols-2"
    >
      <LegalSection {...TERMS.sections[2]!} />
      <div className="space-y-6">
        <div>
          <ByContinuing />
          <Caption>ByContinuing: under every button that signs in</Caption>
        </div>
        <div>
          <p className="flex gap-4 text-xs text-muted-foreground">
            <LegalLinks className="hover:text-foreground" />
          </p>
          <Caption>LegalLinks: at the bottom of a page</Caption>
        </div>
        <div>
          <RulesCard onOk={() => undefined} />
          <Caption>
            RulesCard: on Home, three months after the yes and after every OK
          </Caption>
        </div>
        <div>
          <Button variant="outline" onClick={() => setAsking(true)}>
            Ask
          </Button>
          <Caption>
            AcceptTermsDialog: once, for who had an account before the terms
          </Caption>
        </div>
      </div>
      <AcceptTermsDialog
        open={asking}
        onAccept={() => setAsking(false)}
        onClose={() => setAsking(false)}
      />
    </Specimen>
  );
}
