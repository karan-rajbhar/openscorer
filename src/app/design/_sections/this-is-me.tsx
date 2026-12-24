"use client";

import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { ListCard } from "~/components/ds/list";
import { GoogleMark } from "~/components/google-mark";
import {
  juniors,
  myClaim,
  nils,
  nilsH,
  owls,
  toAnswer,
} from "~/components/claims/examples";
import {
  AnswerRow,
  Busy,
  ClaimCard,
  HowItStands,
  QuietCard,
  ThatsMe,
  WhichIsIt,
  WhoItIs,
} from "~/components/claims/pieces";
import type { Answered } from "~/components/claims/under-way";
import type { ClaimToAnswer, MyClaim } from "~/lib/claims/types";
import { addMeLine } from "~/lib/claims/words";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { Caption, DocSection, Specimen } from "../_components/doc";

const nothing = () => {};

/** The longest there is: it wraps, at 320 px and in large text too. */
const longName = {
  ...nils,
  id: "p3",
  name: "Venkatanarasimharajuvaripeta Balasubramaniam",
  teams: [juniors, owls],
  moreTeams: 3,
};

const MINE: [caption: string, claim: MyClaim, error?: string][] = [
  ["asked: somebody has to say yes", myClaim()],
  [
    "asked: two teams, one with nobody to name",
    myClaim({
      waitingFor: [
        { team: juniors, people: ["Ravi", "Asha"] },
        { team: owls, people: [] },
      ],
    }),
  ],
  ["waits: a team of theirs is playing", myClaim({ state: "waits" })],
  ["moving", myClaim({ state: "moving", moved: 5 })],
  [
    "moving, and stopped half way",
    myClaim({ state: "moving", moved: 5 }),
    NETWORK_ERROR_MESSAGE,
  ],
  ["done: said once", myClaim({ state: "done", moved: 12 })],
  [
    "done, as they wanted to take it back",
    myClaim({ state: "done", moved: 12 }),
    "They said yes already, so it can no longer be taken back.",
  ],
  ["refused: said once", myClaim({ state: "refused" })],
];

const THEIRS: [
  caption: string,
  answered?: Answered,
  error?: string,
  claim?: ClaimToAnswer,
][] = [
  ["the question"],
  [
    "once more, by a link made after a no",
    undefined,
    undefined,
    { ...toAnswer, saidNo: { by: "Asha More" } },
  ],
  ["the answer got lost", undefined, NETWORK_ERROR_MESSAGE],
  ["yes, and other teams have to say so too", { yes: true, state: "asked", moved: 0 }],
  ["yes, while a team of theirs is playing", { yes: true, state: "waits", moved: 0 }],
  ["yes: the matches are moving", { yes: true, state: "moving", moved: 5 }],
  ["yes: stopped half way", { yes: true, state: "moving", moved: 5 }, NETWORK_ERROR_MESSAGE],
  ["yes: done", { yes: true, state: "done", moved: 12 }],
  ["yes, but too late", { yes: true, state: "refused", moved: 0 }],
  ["no", { yes: false, state: "refused", moved: 0 }],
];

/** Somebody with an account takes over the player a scorer added by name. */
export function ThisIsMeSection() {
  return (
    <DocSection
      id="this-is-me"
      title="This is me"
      description="A scorer adds a player by name; later the real one signs in. How they find each other, who says yes, and what each side sees of it."
    >
      <Specimen
        id="spec-is-this-you"
        title="Is this you?"
        usage="Who it is, what becomes theirs in figures, one button. The player's own link (/join) opens on it, and a dialog asks the same from a list or the player's page."
        bodyClassName="grid gap-6 md:grid-cols-2"
      >
        <div>
          <Card className="space-y-4 p-5">
            <WhoItIs player={nils} />
            <ThatsMe player={nils}>
              <Button variant="outline" className="w-full">
                <GoogleMark className="size-5!" />
                Continue with Google
              </Button>
            </ThatsMe>
          </Card>
          <Caption>by their link, signed out</Caption>
        </div>
        <div>
          <Card className="space-y-4 p-5">
            <WhoItIs player={longName} />
            <ThatsMe
              player={longName}
              error={`You and ${longName.name} both played in one match, so that is someone else.`}
            >
              <Button className="w-full">That&apos;s me</Button>
            </ThatsMe>
          </Card>
          <Caption>signed in; a long name, and why it cannot be them</Caption>
        </div>
      </Specimen>

      <Specimen
        id="spec-how-it-stands"
        title="How it stands"
        usage="For the one who said it: on Home, on their own page, on the player's, and on the squad where they were asked. Open ones stay; how it ended is said once."
        bodyClassName="grid gap-6 md:grid-cols-2 xl:grid-cols-3"
      >
        {MINE.map(([caption, claim, error]) => (
          <div key={caption}>
            <ClaimCard claim={claim}>
              <HowItStands
                claim={claim}
                error={error}
                ownPage="#spec-how-it-stands"
                onRemind={nothing}
                onTakeBack={nothing}
                onGoOn={claim.state === "moving" && error ? nothing : undefined}
              />
            </ClaimCard>
            <Caption>{caption}</Caption>
          </div>
        ))}
      </Specimen>

      <Specimen
        id="spec-waiting-for-your-answer"
        title="Waiting for your answer"
        usage="For whoever runs the team: above the squad, and on Home. Three at once. Yes and no both take a second look, as neither can be taken back. Once answered, a row says what came of it, below under 'Answered'."
        bodyClassName="grid gap-6 md:grid-cols-2 xl:grid-cols-3"
      >
        {THEIRS.map(([caption, answered, error, claim = toAnswer]) => (
          <div key={caption}>
            <ListCard>
              <ul>
                <AnswerRow
                  claim={claim}
                  answered={answered}
                  error={error}
                  as="h4"
                  onYes={nothing}
                  onNo={nothing}
                  onGoOn={nothing}
                />
              </ul>
            </ListCard>
            <Caption>{caption}</Caption>
          </div>
        ))}
      </Specimen>

      <Specimen
        id="spec-which-one"
        title="Which one are you?"
        usage="On the squad for who comes by the link in the team's group, and for a new account as 'Is one of these you?'. Names and figures wrap here: one has to be sure which it is."
        bodyClassName="space-y-3"
      >
        <WhichIsIt
          label="Which one are you?"
          players={[nils, nilsH, longName]}
          asked={new Set([nilsH.id])}
          onPick={nothing}
        />
        <Button variant="ghost">None of these</Button>
      </Specimen>

      <Specimen
        id="spec-quiet-cards"
        title="Quiet offers"
        usage="Under a player's figures, or in place of a list that is not there: a line and what can be done, side by side while they fit."
        bodyClassName="grid gap-4 md:grid-cols-2"
      >
        <QuietCard title="Is this you?">
          <Button variant="soft">That&apos;s me</Button>
        </QuietCard>
        <QuietCard title={`${longName.name} is not on OpenScorer yet`}>
          <Button variant="soft">Send their link</Button>
        </QuietCard>
        <QuietCard
          title="Not in the squad yet?"
          note={addMeLine(owls, longName.name)}
        >
          <Button variant="soft">Ask them</Button>
          <Button variant="ghost">Not now</Button>
        </QuietCard>
        <QuietCard title="Somebody waits for your yes">
          <Button variant="soft">Sign in</Button>
        </QuietCard>
        <QuietCard
          title="Played before you signed in?"
          note="Your matches may be here under your name."
        >
          <Button variant="soft">Find my matches</Button>
          <Button variant="ghost">No</Button>
        </QuietCard>
        <Card className="p-4">
          <Busy>Looking for you</Busy>
        </Card>
      </Specimen>
    </DocSection>
  );
}
