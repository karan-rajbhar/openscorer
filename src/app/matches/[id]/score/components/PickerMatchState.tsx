import { RotateCcw } from "lucide-react";
import { Button } from "~/components/ds/button";
import { readBallLabel } from "~/components/matches/scoring-panel";

/**
 * The match at the top of the bowler and new-batter dialogs. They open by
 * themselves over the score and the keypad's Undo, at the two moments a
 * scorer is asked the score and notices a wrong ball: so the score is
 * here, and Undo with the ball it takes back. Kept away from the dialog's
 * Confirm, which is at the bottom.
 */
export function PickerMatchState({
  score,
  overs,
  chase,
  lastBall,
  onUndo,
  undoDisabled = false,
}: {
  /** "110/3" */
  score: string;
  /** "14.0" */
  overs: string;
  /** "Strikers need 37 runs from 36 balls"; null when not chasing. */
  chase?: string | null;
  /** The last ball's label (`deliveryLabel`): "1", "W", "wd+1". */
  lastBall?: string | null;
  /** Takes the last ball back; left out when there is none to take back. */
  onUndo?: () => void;
  undoDisabled?: boolean;
}) {
  const ball = lastBall ? readBallLabel(lastBall) : null;
  const what = ball?.kind === "retired" ? "retirement" : "last ball";
  return (
    <div
      data-testid="picker-match-state"
      className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 py-2 pl-3 pr-2 text-left"
    >
      <div className="min-w-0">
        <p className="font-score tabular-nums">
          <span className="text-lg font-bold leading-none">{score}</span>{" "}
          <span className="whitespace-nowrap text-sm text-muted-foreground">
            {overs} ov
          </span>
        </p>
        {chase && <p className="text-xs text-muted-foreground">{chase}</p>}
      </div>
      {onUndo && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 gap-1.5 px-3"
          onClick={onUndo}
          disabled={undoDisabled}
          // Starts with what the button shows, for voice control.
          aria-label={
            ball && ball.kind !== "retired"
              ? `Undo ${what}: ${ball.spoken}`
              : `Undo ${what}`
          }
        >
          <RotateCcw aria-hidden="true" />
          Undo {what}
        </Button>
      )}
    </div>
  );
}
