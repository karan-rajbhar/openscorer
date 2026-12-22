"use client";

import { useState } from "react";
import { Button as DsButton } from "~/components/ds/button";
import { ActionMenu } from "~/components/ds/action-menu";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { isTwoInningsMatch, playBreakName } from "~/lib/multi-innings";
import { useMatchClubChoices } from "~/lib/hooks/useMatchQueries";
import { cn } from "~/lib/utils";
import {
  Tv,
  UserPlus,
  Users,
  Shield,
  ShieldAlert,
  UserCog,
  SlidersHorizontal,
  Sun,
  MoreHorizontal,
  CloudRain,
  ChevronDown,
  Volume2,
  Keyboard,
  Compass,
  HeartPulse,
  Crosshair,
  Share2,
  MessageCircle,
  Trash2,
  Flag,
  Wrench,
  Coffee,
  Handshake,
} from "lucide-react";
import {
  matchShareMessage,
  matchShareUrl,
  whatsappShareUrl,
} from "~/lib/share-match";
import { DlsCalculatorModal, MatchScorersDialog } from "./dialogs";
import type { LoadedScreen } from "./use-scoring-screen";

/** The Match Tools menu (match-level actions). */
export function MatchToolsMenu({ s }: { s: LoadedScreen }) {
  const {
    setActionsMenuOpen,
    sunlightMode,
    isScorer,
    setShowMatchSettingsDialog,
    setShowEndInnings,
    isInningsComplete,
    match,
    isChase,
    setShowReviseTargetDialog,
    strikerDisplay,
    setRetireTarget,
    nonStrikerDisplay,
    setShowPenaltyBonusDialog,
    user,
    setShowInviteDialog,
    toggleWagonWheelPrompt,
    wagonWheelPrompt,
    toggleVoiceAnnouncements,
    voiceAnnouncements,
    toggleSunlightMode,
    setShowShortcuts,
    canDeleteMatch,
    setShowDeleteMatchDialog,
    setShowAbandonMatchDialog,
    actionsMenuOpen,
    showClubDialog,
    setShowClubDialog,
    setShowAddPlayerDialog,
    setShowFixMistake,
    setShowPlayBreak,
    setConfirmDraw,
    matchShare,
  } = s;
  const twoInnings = isTwoInningsMatch(match);
  const club = useMatchClubChoices(
    match,
    user?.id,
    isScorer,
    actionsMenuOpen || showClubDialog,
  );
  const [showDls, setShowDls] = useState(false);
  const [showScorers, setShowScorers] = useState(false);
  const live = match.status === "live";
  // The top bar has only back, the views and this: Squads and Share live
  // here too. Fix a mistake has the keypad's pencil (S5).
  return (
    <>
      <ActionMenu
        title="Match tools"
        onOpenChange={setActionsMenuOpen}
        contentClassName="w-64"
        trigger={
          <DsButton
            variant="surface"
            size="icon"
            className={cn(
              "shrink-0 sm:w-auto sm:px-4",
              sunlightMode && "border-2 border-black bg-white font-bold text-black",
            )}
            // Named as it reads from sm up (X4); phones show ⋯ alone.
            aria-label="Match tools"
            title="Match tools & scoring options"
          >
            <span className="hidden sm:inline">Match tools</span>
            <MoreHorizontal className="sm:hidden" />
            <ChevronDown className="hidden opacity-60 sm:inline" />
          </DsButton>
        }
        groups={[
          // First: the screen is scored outdoors, and this is what helps
          // in bright light (S13), not three groups down.
          {
            items: [
              {
                key: "sunlight",
                label: `Sunlight mode: ${sunlightMode ? "On" : "Off"}`,
                icon: Sun,
                onSelect: toggleSunlightMode,
              },
            ],
          },
          {
            label: "This match",
            items: [
              // First: any ball, any over (the keypad has it as a word too).
              // Replace below moves a whole match, for a wrong player only.
              isScorer && {
                key: "fix",
                label: "Fix a mistake",
                icon: Wrench,
                onSelect: () => setShowFixMistake(true),
              },
              {
                key: "squads",
                label: "Squads: add or remove players",
                icon: Users,
                onSelect: () => setShowAddPlayerDialog(true),
              },
              isScorer && {
                key: "settings",
                label: "Match settings",
                icon: SlidersHorizontal,
                onSelect: () => setShowMatchSettingsDialog(true),
              },
              // The team sheet, where any player can be replaced.
              isScorer && {
                key: "replace",
                label: "Replace a player",
                icon: UserCog,
                href: `/matches/${match.id}/players`,
              },
              // The main match's chase only (updateTargetRuns refuses others,
              // and a two-innings match's target follows its totals).
              live &&
                isScorer &&
                isChase &&
                !isTwoInningsMatch(match) &&
                !isSuperOverInnings(match, match.current_innings ?? 1) && {
                  key: "target",
                  label: "Revise target / overs",
                  icon: Crosshair,
                  onSelect: () => setShowReviseTargetDialog(true),
                },
              live &&
                isScorer &&
                strikerDisplay && {
                  key: "retire-striker",
                  label: `Retire ${strikerDisplay.name}`,
                  icon: HeartPulse,
                  onSelect: () =>
                    setRetireTarget({
                      playerId: strikerDisplay.id,
                      playerName: strikerDisplay.name,
                    }),
                },
              live &&
                isScorer &&
                nonStrikerDisplay && {
                  key: "retire-non-striker",
                  label: `Retire ${nonStrikerDisplay.name}`,
                  icon: HeartPulse,
                  onSelect: () =>
                    setRetireTarget({
                      playerId: nonStrikerDisplay.id,
                      playerName: nonStrikerDisplay.name,
                    }),
                },
              live &&
                isScorer && {
                  key: "penalty",
                  label: "Penalty / bonus runs",
                  icon: ShieldAlert,
                  onSelect: () => setShowPenaltyBonusDialog(true),
                },
              // Always here; the scoreboard shows it only near the end (S13).
              live &&
                isScorer &&
                !isInningsComplete && {
                  key: "end-innings",
                  label: twoInnings ? "Declare or end innings" : "End innings",
                  icon: Flag,
                  onSelect: () => setShowEndInnings(true),
                },
              // A two-innings match: its breaks and days, and a draw when
              // time runs out.
              live &&
                isScorer &&
                twoInnings && {
                  key: "play-break",
                  label: match.play_break
                    ? `${playBreakName(match.play_break)}: resume play`
                    : "Lunch, tea or stumps",
                  icon: Coffee,
                  onSelect: () => setShowPlayBreak(true),
                },
              live &&
                isScorer &&
                twoInnings && {
                  key: "draw",
                  label: "Draw the match (time is up)",
                  icon: Handshake,
                  destructive: true,
                  onSelect: () => setConfirmDraw(true),
                },
              live &&
                isScorer &&
                !twoInnings && {
                  key: "dls",
                  label: "DLS calculator",
                  icon: CloudRain,
                  onSelect: () => setShowDls(true),
                },
              (live || match.status === "scheduled") &&
                isScorer && {
                  key: "abandon",
                  label: "End the match early (rain, walkover)",
                  icon: Flag,
                  destructive: true,
                  onSelect: () => setShowAbandonMatchDialog(true),
                },
            ],
          },
          {
            label: "People",
            items: [
              isScorer && {
                key: "scorers",
                label: "Add or invite scorers",
                icon: Users,
                onSelect: () => setShowScorers(true),
              },
              club.offer && {
                key: "club",
                label: match.club_id ? "Change club" : "Add to club",
                icon: Shield,
                onSelect: () => setShowClubDialog(true),
              },
              {
                key: "invite",
                label: "Invite someone to OpenScorer",
                icon: UserPlus,
                onSelect: () => setShowInviteDialog(true),
              },
            ],
          },
          {
            label: "Share",
            items: [
              {
                key: "share",
                label: live ? "Share the live score" : "Share the result",
                icon: Share2,
                onPointerDown: matchShare.prepare,
                onSelect: () => void matchShare.share(),
              },
              {
                key: "overlay",
                label: "Open the broadcast overlay",
                icon: Tv,
                href: `/overlay/${match.id}`,
                external: true,
              },
              {
                key: "whatsapp",
                label: "Share on WhatsApp",
                icon: MessageCircle,
                href: whatsappShareUrl(
                  matchShareMessage(match, matchShareUrl(match.id)),
                ),
                external: true,
              },
            ],
          },
          {
            label: "Preferences",
            items: [
              {
                key: "wagon",
                label: `Wagon wheel prompt: ${wagonWheelPrompt ? "On" : "Off"}`,
                icon: Compass,
                onSelect: toggleWagonWheelPrompt,
              },
              {
                key: "voice",
                label: `Voice announcements: ${voiceAnnouncements ? "On" : "Off"}`,
                icon: Volume2,
                onSelect: toggleVoiceAnnouncements,
              },
              {
                key: "shortcuts",
                label: "Keyboard shortcuts",
                icon: Keyboard,
                desktopOnly: true,
                onSelect: () => setShowShortcuts(true),
              },
            ],
          },
          {
            items: [
              canDeleteMatch && {
                key: "delete",
                label: "Delete match",
                icon: Trash2,
                destructive: true,
                onSelect: () => setShowDeleteMatchDialog(true),
              },
            ],
          },
        ]}
      />
      {live && isScorer && showDls && (
        <DlsCalculatorModal
          match={match}
          canEdit={isScorer}
          open
          onOpenChange={setShowDls}
        />
      )}
      {isScorer && showScorers && (
        <MatchScorersDialog
          matchId={match.id}
          match={match}
          isCreator={match.created_by === user?.id}
          open
          onOpenChange={setShowScorers}
        />
      )}
    </>
  );
}
