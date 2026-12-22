"use client";

/** The scoring screen's dialogs, each loaded when it is first opened. */

import dynamic from "next/dynamic";

export const TossDialog = dynamic(
  () => import("../components/TossDialog").then((m) => m.TossDialog),
  { ssr: false },
);

export const BatsmenDialog = dynamic(
  () => import("../components/BatsmenDialog").then((m) => m.BatsmenDialog),
  { ssr: false },
);

export const BowlerDialog = dynamic(
  () => import("../components/BowlerDialog").then((m) => m.BowlerDialog),
  { ssr: false },
);

export const WicketDialog = dynamic(
  () => import("../components/WicketDialog").then((m) => m.WicketDialog),
  { ssr: false },
);

export const EditBallDialog = dynamic(
  () => import("../components/EditBallDialog").then((m) => m.EditBallDialog),
  { ssr: false },
);

export const SquadManagerDialog = dynamic(
  () =>
    import("../components/SquadManagerDialog").then((m) => m.SquadManagerDialog),
  { ssr: false },
);

export const PotmDialog = dynamic(
  () => import("../components/PotmDialog").then((m) => m.PotmDialog),
  { ssr: false },
);

export const MatchSettingsDialog = dynamic(
  () =>
    import("../components/MatchSettingsDialog").then(
      (m) => m.MatchSettingsDialog,
    ),
  { ssr: false },
);

export const PenaltyBonusDialog = dynamic(
  () =>
    import("../components/PenaltyBonusDialog").then((m) => m.PenaltyBonusDialog),
  { ssr: false },
);

export const PlayBreakDialog = dynamic(
  () => import("../components/PlayBreakDialog").then((m) => m.PlayBreakDialog),
  { ssr: false },
);

export const AbandonMatchDialog = dynamic(
  () =>
    import("../components/AbandonMatchDialog").then((m) => m.AbandonMatchDialog),
  { ssr: false },
);

export const DeleteMatchDialog = dynamic(
  () =>
    import("~/components/matches/delete-match-dialog").then(
      (m) => m.DeleteMatchDialog,
    ),
  { ssr: false },
);

export const RetirePlayerDialog = dynamic(
  () =>
    import("../components/RetirePlayerDialog").then((m) => m.RetirePlayerDialog),
  { ssr: false },
);

export const ReviseTargetDialog = dynamic(
  () =>
    import("../components/ReviseTargetDialog").then((m) => m.ReviseTargetDialog),
  { ssr: false },
);

export const DlsCalculatorModal = dynamic(
  () =>
    import("~/components/matches/dls-calculator-modal").then(
      (m) => m.DlsCalculatorModal,
    ),
  { ssr: false },
);

export const MatchScorersDialog = dynamic(
  () =>
    import("~/components/matches/match-scorers-dialog").then(
      (m) => m.MatchScorersDialog,
    ),
  { ssr: false },
);

export const InviteDialog = dynamic(
  () => import("~/components/invite-dialog").then((m) => m.InviteDialog),
  { ssr: false },
);

export const FixMistakeDialog = dynamic(
  () =>
    import("../components/FixMistakeDialog").then((m) => m.FixMistakeDialog),
  { ssr: false },
);

export const UnsavedActionsDialog = dynamic(
  () =>
    import("../components/UnsavedActionsDialog").then(
      (m) => m.UnsavedActionsDialog,
    ),
  { ssr: false },
);

/** Fetches the code of the dialogs above (used before going offline). */
export function preloadScoringDialogs(): Promise<unknown> {
  return Promise.allSettled([
    import("../components/TossDialog"),
    import("../components/BatsmenDialog"),
    import("../components/BowlerDialog"),
    import("../components/WicketDialog"),
    import("../components/EditBallDialog"),
    import("../components/SquadManagerDialog"),
    import("../components/PotmDialog"),
    import("../components/MatchSettingsDialog"),
    import("../components/PenaltyBonusDialog"),
    import("../components/AbandonMatchDialog"),
    import("../components/RetirePlayerDialog"),
    import("../components/ReviseTargetDialog"),
    import("~/components/matches/dls-calculator-modal"),
    import("~/components/matches/match-scorers-dialog"),
    import("~/components/invite-dialog"),
    import("../components/FixMistakeDialog"),
    import("../components/UnsavedActionsDialog"),
  ]);
}
