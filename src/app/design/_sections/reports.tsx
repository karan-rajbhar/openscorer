"use client";

import { Card } from "~/components/ds/card";
import {
  AboutChild,
  OneLine,
  ReportCard,
  Reasons,
} from "~/components/reports/pieces";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import type { ShownReport } from "~/lib/reports/moderate";
import type { ReportReason } from "~/lib/reports/words";
import { Caption, DocSection, Specimen } from "../_components/doc";

const nothing = async () => {};

const AT = "2026-12-24T10:00:00Z";
const said = (why: ReportReason, text: string | null = null) => ({
  why,
  reason: why,
  text,
  at: AT,
});
const team: ShownReport = {
  id: "team_t1",
  kind: "team",
  path: "#reports",
  name: "Riverside",
  nameNow: "Riverside",
  picture: null,
  covered: [],
  hidden: null,
  back: false,
  due: "2099-12-25T22:00:00Z",
  maker: "Asha More",
  times: 3,
  said: [
    said("rude", "Their name is a swear word in our language."),
    said("rude"),
    said("not_real"),
  ],
  at: AT,
  open: true,
  done: [],
  can: ["picture", "name", "account", "fine"],
};

const SHOWN: [caption: string, report: ShownReport][] = [
  ["open, with all that can be done", team],
  [
    "a picture, large enough to judge, and the longest name",
    {
      ...team,
      kind: "player",
      picture: "/icon.svg",
      maker: null,
      name: "Venkatanarasimharajuvaripeta",
      nameNow: "Venkatanarasimharajuvaripeta Balasubramaniam",
    },
  ],
  [
    "naked or sexual: hidden by itself, and covered until a tap",
    {
      ...team,
      said: [said("sexual")],
      times: 1,
      covered: [{ link: "/icon.svg", up: false }],
      hidden: AT,
      back: true,
      due: null,
    },
  ],
  [
    "a child, late, and they have put up another picture since",
    {
      ...team,
      said: [said("child"), said("pretends")],
      times: 2,
      covered: [
        { link: "/icon.svg", up: false },
        { link: "/no-such-picture.png", up: true },
      ],
      hidden: AT,
      due: AT,
    },
  ],
  [
    "something was done, and more can be",
    {
      ...team,
      open: false,
      due: null,
      covered: [{ link: "/icon.svg", up: false }],
      back: true,
      can: ["name", "account", "fine"],
      done: [{ what: "picture", at: AT, by: "Asha More" }],
    },
  ],
  [
    "it is gone",
    { ...team, due: null, times: 1, nameNow: null, can: ["fine"] },
  ],
  ["one's own", { ...team, can: [] }],
];

export function ReportsSection() {
  return (
    <DocSection
      id="reports"
      title="Report and block"
      description="Behind ⋯ on a player, team, club, tournament and match. The reason is sent as it is tapped: two taps, and thanks. A picture reported as naked or sexual is hidden by that, until a moderator has looked: it is covered on their card. Blocking says what it does before it is done, and is taken back in the same place."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Specimen title="Why" usage="While it is under way a second tap does nothing. What did not go says so, and can be tapped again.">
          <div className="space-y-3">
            <Reasons sending="rude" error={null} send={nothing} />
            <Reasons sending={null} error={NETWORK_ERROR_MESSAGE} send={nothing} />
          </div>
        </Specimen>
        <Specimen title="One line more" usage="After the thanks, and only if they like. About a child there is a number to say on the phone before it, the same one that a moderator sees, and whom to call.">
          <Card className="space-y-4 p-4">
            <AboutChild path={team.path} />
            <OneLine added={false} sending={null} error={null} addLine={nothing} />
          </Card>
        </Specimen>
        {SHOWN.map(([caption, report]) => (
          <div key={caption} className="min-w-0 space-y-2">
            <ReportCard report={report} busy={null} onAct={nothing} />
            <Caption>{caption}</Caption>
          </div>
        ))}
      </div>
    </DocSection>
  );
}
