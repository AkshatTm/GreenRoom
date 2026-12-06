import { useState } from "react";
import {
  Button,
  ChecklistRow,
  Dialog,
  EmptyState,
  Kbd,
  LevelMeter,
  MetricTile,
  Panel,
  SegmentedRating,
  Stage,
  StatusChip,
  StepperRail,
  TimeBar,
  TimerDisplay,
  TranscriptLine,
  type DecoratedWord,
} from "@/components/ui";
import { useAppContext } from "@/components/AppContext";

const sampleWords: DecoratedWord[] = [
  { word: "So", start: 1.0, end: 1.2, highlight: "candidate", pauseAfterSeconds: null },
  { word: "[UM]", start: 1.3, end: 1.6, highlight: "sound", pauseAfterSeconds: null },
  { word: "the", start: 1.7, end: 1.85, highlight: "none", pauseAfterSeconds: null },
  { word: "the", start: 1.9, end: 2.05, highlight: "repeat", pauseAfterSeconds: 2.8 },
  { word: "point", start: 4.85, end: 5.2, highlight: "none", pauseAfterSeconds: null },
  { word: "is", start: 5.25, end: 5.4, highlight: "none", pauseAfterSeconds: null },
  { word: "clarity.", start: 5.45, end: 5.9, highlight: "none", pauseAfterSeconds: null },
];

export function GalleryScreen() {
  const { showToast } = useAppContext();
  const [ratingA, setRatingA] = useState<number | undefined>(0);
  const [ratingB, setRatingB] = useState<number | undefined>(1);
  const [ratingC, setRatingC] = useState<number | undefined>(2);
  const [ratingUnrated, setRatingUnrated] = useState<number | undefined>(undefined);
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="m-0 text-[28px] font-semibold text-text">Component gallery</h1>
        <p className="mt-1 mb-0 text-[14px] text-text-muted">
          Every primitive in Section 15.5 shown across all states for visual QA.
        </p>
      </div>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">Buttons and Kbd</h2>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="primary" kbd="Enter">
            Start practice
          </Button>
          <Button variant="secondary" kbd="R">
            New topic
          </Button>
          <Button variant="ghost">Skip for now</Button>
          <Button variant="danger" kbd="Space">
            Stop
          </Button>
          <Button variant="primary" size="sm">
            Save focus
          </Button>
          <Button variant="secondary" size="sm" disabled>
            Disabled
          </Button>
          <Button variant="primary" loading>
            Saving
          </Button>
          <Kbd>I</Kbd>
          <Kbd>C</Kbd>
          <Kbd>?</Kbd>
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">
          SegmentedRating and ChecklistRow
        </h2>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <SegmentedRating value={ratingA} onChange={setRatingA} label="Sample Never" />
          <SegmentedRating value={ratingB} onChange={setRatingB} label="Sample Sometimes" />
          <SegmentedRating value={ratingC} onChange={setRatingC} label="Sample Often" />
        </div>
        <div className="mt-4 overflow-hidden rounded-control border border-border bg-bg">
          <ChecklistRow
            id="A1"
            label="Stutter / restarting sentences"
            value={ratingA}
            onChange={setRatingA}
          />
          <ChecklistRow
            id="A2"
            label="Filler sounds (um, uh)"
            value={ratingB}
            focused
            onChange={setRatingB}
          />
          <ChecklistRow
            id="A3"
            label="Long awkward pauses"
            value={ratingUnrated}
            unratedError
            onChange={setRatingUnrated}
          />
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">
          Stage, TimerDisplay, TimeBar and LevelMeter
        </h2>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Stage className="aspect-video">
            <div className="flex h-full w-full items-center justify-center text-text-muted">
              Idle stage
            </div>
            <div className="stage-scrim absolute inset-x-0 bottom-0 p-4">
              <TimerDisplay label="2:45" phase="normal" size="research" />
            </div>
            <TimeBar
              elapsedSeconds={15}
              targetSeconds={180}
              phase="normal"
              className="absolute inset-x-0 bottom-0"
            />
          </Stage>
          <Stage live className="aspect-video">
            <div className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-pill bg-bg/80 px-2.5 py-1 text-[12px] font-medium text-text">
              <span className="tally-dot-pulse h-2 w-2 rounded-pill bg-tally" />
              Recording
            </div>
            <div className="stage-scrim absolute inset-x-0 bottom-0 p-4">
              <TimerDisplay label="+0:14" phase="red" size="research" />
            </div>
            <TimeBar
              elapsedSeconds={314}
              targetSeconds={300}
              phase="red"
              isOvertime
              className="absolute inset-x-0 bottom-0"
            />
          </Stage>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-6">
          <TimerDisplay label="0:24" phase="amber" size="research" />
          <div className="flex flex-col gap-3">
            <LevelMeter dbfs={-48} label="Quiet (-48 dBFS)" />
            <LevelMeter dbfs={-18} label="Good (-18 dBFS)" />
            <LevelMeter dbfs={-6} label="Loud (-6 dBFS)" />
            <LevelMeter dbfs={-1} label="Clipping (-1 dBFS)" />
          </div>
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">StatusChip and StepperRail</h2>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StatusChip state="queued" />
          <StatusChip state="transcribing" progress={0.42} />
          <StatusChip state="computing" />
          <StatusChip state="done" />
          <StatusChip state="error" onRetry={() => showToast("Retry queued")} />
        </div>
        <div className="mt-4 max-w-[240px]">
          <StepperRail
            onSelect={() => undefined}
            items={[
              { id: "audio", label: "🎧 Audio only", subtitle: "85/100", state: "done" },
              { id: "video", label: "🎥 Video only", subtitle: "In progress", state: "current" },
              { id: "both", label: "🎬 Both", subtitle: "Not started", state: "locked" },
              { id: "focus", label: "Focus check", subtitle: "Not started", state: "locked" },
            ]}
          />
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">MetricTile</h2>
        <div className="mt-4 grid grid-cols-4 gap-4">
          <MetricTile
            label="um/uh per min"
            value="3.4"
            unit="/min"
            delta={{ direction: "down", text: "1.5", lowerIsBetter: true }}
          />
          <MetricTile
            label="Words per minute"
            value="142.0"
            unit="WPM"
            delta={{ direction: "up", text: "6.4", lowerIsBetter: false }}
          />
          <MetricTile
            label="Long pauses"
            value="3"
            delta={{ direction: "up", text: "1", lowerIsBetter: true }}
            detail="Longest 2.8 s at 1:14"
          />
          <MetricTile label="Loading state" value="" loading />
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">TranscriptLine</h2>
        <div className="mt-3">
          <TranscriptLine
            startSeconds={1}
            words={sampleWords}
            activeTimeSeconds={5.0}
            onSeek={(t) => showToast(`Seeked to ${t.toFixed(1)} s`)}
          />
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">Toast, Dialog and EmptyState</h2>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" onClick={() => showToast("Report copied")}>
            Show toast
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setDialogOpen(true)}>
            Open dialog
          </Button>
        </div>
        <div className="mt-4">
          <EmptyState
            message="Charts appear after two sessions."
            action={<Button variant="primary">Start practice</Button>}
          />
        </div>
      </Panel>

      <Dialog
        open={dialogOpen}
        title="Confirm action"
        onClose={() => setDialogOpen(false)}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setDialogOpen(false);
                showToast("Confirmed");
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="m-0">Dialogs stay centred at max 440 px with the primary action on the right.</p>
      </Dialog>
    </div>
  );
}
