"use client";

import { Card } from "~/components/ds/card";
import { OneLine, ReportCard, Reasons } from "~/components/reports/pieces";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import type { ShownReport } from "~/lib/reports/moderate";
import { Caption, DocSection, Specimen } from "../_components/doc";

const nothing = async () => {};

const AT = "2026-12-24T10:00:00Z";
const team: ShownReport = {
  id: "team_t1",
  kind: "team",
  path: "#reports",
  name: "Riverside",
  nameNow: "Riverside",
  picture: null,
  times: 3,
  said: [
    { why: "rude", text: "Their name is a swear word in our language.", at: AT, signedIn: true },
    { why: "rude", text: null, at: AT, signedIn: true },
    { why: "not_real", text: null, at: AT, signedIn: false },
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
      name: "Venkatanarasimharajuvaripeta",
      nameNow: "Venkatanarasimharajuvaripeta Balasubramaniam",
    },
  ],
  [
    "something was done, and more can be",
    {
      ...team,
      open: false,
      can: ["name", "account"],
      done: [{ what: "picture", at: AT, by: "Asha More" }],
    },
  ],
  ["it is gone", { ...team, times: 1, nameNow: null, can: ["fine"] }],
  ["one's own", { ...team, can: [] }],
];

export function ReportsSection() {
  return (
    <DocSection
      id="reports"
      title="Report and block"
      description="Behind ⋯ on a player, team, club, tournament and match. The reason is sent as it is tapped: two taps, and thanks. Blocking says what it does before it is done, and is taken back in the same place."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Specimen title="Why" usage="While it is under way a second tap does nothing. What did not go says so, and can be tapped again.">
          <div className="space-y-3">
            <Reasons sending="rude" error={null} send={nothing} />
            <Reasons sending={null} error={NETWORK_ERROR_MESSAGE} send={nothing} />
          </div>
        </Specimen>
        <Specimen title="One line more" usage="After the thanks, and only if they like.">
          <Card className="p-4">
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
