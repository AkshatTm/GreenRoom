import { useState, type ReactNode } from "react";
import {
  Button,
  ChecklistRow,
  CoverageRow,
  Dialog,
  EmptyState,
  FilterChip,
  ItemMultiSelect,
  Kbd,
  LevelMeter,
  MetricTile,
  NotesGroup,
  PillarHeader,
  RedFlagList,
  SegmentedRating,
  Stage,
  StatusChip,
  StepperRail,
  TechniqueCard,
  TimeBar,
  TimerDisplay,
  TranscriptLine,
  type DecoratedWord,
} from "@/components/ui";
import { DeleteSessionButton } from "@/components/session/DeleteSessionButton";
import { JobNotice } from "@/components/review/JobNotice";
import { TimePicker } from "@/components/session/TimePicker";
import { useAppContext } from "@/components/AppContext";
import { allChecklistItems } from "@/lib/config";

const sampleWords: DecoratedWord[] = [
  {
    word: "So",
    start: 1.0,
    end: 1.2,
    highlight: "candidate",
    pauseAfterSeconds: null,
  },
  {
    word: "[UM]",
    start: 1.3,
    end: 1.6,
    highlight: "sound",
    pauseAfterSeconds: null,
  },
  {
    word: "the",
    start: 1.7,
    end: 1.85,
    highlight: "none",
    pauseAfterSeconds: null,
  },
  {
    word: "the",
    start: 1.9,
    end: 2.05,
    highlight: "repeat",
    pauseAfterSeconds: 2.8,
  },
  {
    word: "point",
    start: 4.85,
    end: 5.2,
    highlight: "none",
    pauseAfterSeconds: null,
  },
  {
    word: "is",
    start: 5.25,
    end: 5.4,
    highlight: "none",
    pauseAfterSeconds: null,
  },
  {
    word: "clarity.",
    start: 5.45,
    end: 5.9,
    highlight: "none",
    pauseAfterSeconds: null,
  },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 border-t border-border pt-6">
      <h2 className="m-0 text-[20px] font-semibold text-text">{title}</h2>
      {children}
    </section>
  );
}

export function GalleryScreen() {
  const { showToast, rubric } = useAppContext();
  const [ratingA, setRatingA] = useState<number | undefined>(0);
  const [ratingB, setRatingB] = useState<number | undefined>(1);
  const [ratingC, setRatingC] = useState<number | undefined>(2);
  const [ratingUnrated, setRatingUnrated] = useState<number | undefined>(
    undefined,
  );
  const [expandedRow, setExpandedRow] = useState<string | null>("A6");
  const [checkedFlags, setCheckedFlags] = useState<string[]>(["RF-C1"]);
  const [notes, setNotes] = useState<Record<string, string>>({
    queen: "[0:42] Pace steadied after the opening question.",
    princess: "",
  });
  const [techCollapsed, setTechCollapsed] = useState(false);
  const [selectedFocusItems, setSelectedFocusItems] = useState<string[]>([
    "A6",
    "B6",
  ]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [chip, setChip] = useState("All");
  const [seconds, setSeconds] = useState<number | null>(180);

  const items = allChecklistItems(rubric.checklists);
  const a1 = items.find((i) => i.id === "A1")!;
  const a6 = items.find((i) => i.id === "A6")!;
  const a7 = items.find((i) => i.id === "A7")!;
  const passCFlags =
    rubric.checklists.passes.find((p) => p.pass === "both")?.red_flags ?? [];
  const techCategory = rubric.techniques.categories[1];

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="m-0 text-[28px] font-semibold text-text">
          Component gallery
        </h1>
        <p className="mt-1 mb-0 text-[14px] text-text-muted">
          Every shared component in its main states, for visual QA.
        </p>
      </div>

      <Section title="Buttons and Kbd">
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="primary" kbd="Enter">
            Start practice
          </Button>
          <Button variant="secondary" kbd="R">
            Skip topic (2 left)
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
          <Kbd>G</Kbd>
          <Kbd>K</Kbd>
          <Kbd>D</Kbd>
          <Kbd>?</Kbd>
        </div>
      </Section>

      <Section title="SegmentedRating, PillarHeader and ChecklistRow">
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <SegmentedRating
            value={ratingA}
            onChange={setRatingA}
            label="Sample Missing"
          />
          <SegmentedRating
            value={ratingB}
            onChange={setRatingB}
            label="Sample Partly"
          />
          <SegmentedRating
            value={ratingC}
            onChange={setRatingC}
            label="Sample Strong"
          />
        </div>
        <div className="mt-4 overflow-hidden rounded-control border border-border bg-bg">
          <PillarHeader icon="" label="Queen: Delivery" rated={2} total={3} />
          <ChecklistRow
            id={a1.id}
            label={a1.label}
            check={a1.check}
            anchor0={a1.anchor_0}
            anchor2={a1.anchor_2}
            value={ratingC}
            expanded={expandedRow === a1.id}
            onToggleExpand={() =>
              setExpandedRow((p) => (p === a1.id ? null : a1.id))
            }
            onChange={setRatingC}
          />
          <ChecklistRow
            id={a6.id}
            label={a6.label}
            check={a6.check}
            anchor0={a6.anchor_0}
            anchor2={a6.anchor_2}
            value={ratingB}
            focused
            isFocusTarget
            expanded={expandedRow === a6.id}
            onToggleExpand={() =>
              setExpandedRow((p) => (p === a6.id ? null : a6.id))
            }
            onChange={setRatingB}
          />
          <ChecklistRow
            id={a7.id}
            label={a7.label}
            check={a7.check}
            anchor0={a7.anchor_0}
            anchor2={a7.anchor_2}
            value={ratingUnrated}
            unratedError
            expanded={expandedRow === a7.id}
            onToggleExpand={() =>
              setExpandedRow((p) => (p === a7.id ? null : a7.id))
            }
            onChange={setRatingUnrated}
          />
        </div>
      </Section>

      <Section title="RedFlagList and NotesGroup">
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="overflow-hidden rounded-control border border-border bg-bg">
            <div className="px-4 pt-3 text-[12px] font-medium text-text-muted">
              Pre-reveal (auto flags pending)
            </div>
            <RedFlagList
              flags={passCFlags}
              checked={checkedFlags}
              revealed={false}
              onToggle={(flagId) =>
                setCheckedFlags((prev) =>
                  prev.includes(flagId)
                    ? prev.filter((x) => x !== flagId)
                    : [...prev, flagId],
                )
              }
            />
          </div>
          <div className="overflow-hidden rounded-control border border-border bg-bg">
            <div className="px-4 pt-3 text-[12px] font-medium text-text-muted">
              Post-reveal (auto RF-C5 triggered)
            </div>
            <RedFlagList
              flags={passCFlags}
              checked={checkedFlags}
              autoValues={{ "RF-C4": false, "RF-C5": true }}
              revealed
              disabled
              onToggle={() => undefined}
            />
          </div>
        </div>
        <div className="mt-4 overflow-hidden rounded-control border border-border bg-bg">
          <NotesGroup
            pillars={["queen", "princess"]}
            values={notes}
            currentTimeSeconds={95}
            onChange={(pillar, text) =>
              setNotes((prev) => ({ ...prev, [pillar]: text }))
            }
          />
        </div>
      </Section>

      <Section title="TechniqueCard, ItemMultiSelect and CoverageRow">
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <TechniqueCard
            categoryRow={techCategory}
            techniques={rubric.techniques.techniques}
            collapsed={techCollapsed}
            onToggleCollapse={() => setTechCollapsed((prev) => !prev)}
          />
          <div className="flex flex-col gap-4">
            <ItemMultiSelect
              items={items}
              selected={selectedFocusItems}
              onChange={setSelectedFocusItems}
              max={3}
            />
            <div className="flex flex-col gap-2.5 rounded-control border border-border bg-bg p-4">
              <CoverageRow category="Technology" done={12} total={15} />
              <CoverageRow
                category="Politics & governance"
                done={6}
                total={15}
              />
              <CoverageRow category="Abstract" done={0} total={15} />
            </div>
          </div>
        </div>
      </Section>

      <Section title="Stage, TimerDisplay, TimeBar and LevelMeter">
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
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
      </Section>

      <Section title="StatusChip and StepperRail">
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
              {
                id: "audio",
                label: "Audio only",
                subtitle: "85/100",
                state: "done",
              },
              {
                id: "video",
                label: "Video only",
                subtitle: "In progress",
                state: "current",
              },
              {
                id: "both",
                label: "Both",
                subtitle: "Not started",
                state: "locked",
              },
              {
                id: "focus",
                label: "Focus check",
                subtitle: "Not started",
                state: "locked",
              },
            ]}
          />
        </div>
      </Section>

      <Section title="MetricTile">
        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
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
      </Section>

      <Section title="TranscriptLine">
        <div className="mt-3">
          <TranscriptLine
            startSeconds={1}
            words={sampleWords}
            activeTimeSeconds={5.0}
            onSeek={(t) => showToast(`Seeked to ${t.toFixed(1)} s`)}
          />
        </div>
      </Section>

      <Section title="FilterChip and TimePicker">
        <div className="mt-4 flex flex-wrap gap-2">
          {["All", "Technology", "Abstract"].map((label) => (
            <FilterChip
              key={label}
              selected={chip === label}
              onClick={() => setChip(label)}
            >
              {label}
            </FilterChip>
          ))}
        </div>
        <div className="mt-4 max-w-[420px]">
          <TimePicker
            title="Research time"
            presets={[
              { label: "3 min", seconds: 180 },
              { label: "5 min", seconds: 300 },
              { label: "No limit", seconds: null },
            ]}
            value={seconds}
            onChange={setSeconds}
            summary={
              seconds === null ? "No time limit." : `${seconds / 60} minutes.`
            }
          />
        </div>
      </Section>

      <Section title="DeleteSessionButton and JobNotice">
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {[false, true].map((iconOnly) => (
            <DeleteSessionButton
              key={String(iconOnly)}
              iconOnly={iconOnly}
              session={{
                id: "gallery-example",
                sessionNumber: 0,
                topic: "Example session",
              }}
              onDeleted={() => undefined}
            />
          ))}
        </div>
        <div className="mt-4 flex max-w-[480px] flex-col gap-4">
          {(["transcribing", "error"] as const).map((state) => (
            <JobNotice
              key={state}
              job={{
                id: 0,
                sessionId: "gallery-example",
                state,
                errorMessage:
                  state === "error" ? "The worker stopped unexpectedly." : null,
                progress: 0.42,
                etaSeconds: null,
                createdAt: "",
                updatedAt: "",
              }}
              onRetry={() => showToast("Retry queued")}
            />
          ))}
        </div>
      </Section>

      <Section title="Toast, Dialog and EmptyState">
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => showToast("Report copied")}
          >
            Show toast
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              showToast("Evaluator pack saved", {
                label: "Open folder",
                onClick: () => showToast("Opened folder"),
              })
            }
          >
            Show action toast
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setDialogOpen(true)}
          >
            Open dialog
          </Button>
        </div>
        <div className="mt-4">
          <EmptyState
            message="Charts appear after your first reviewed session."
            action={<Button variant="primary">Start practice</Button>}
          />
        </div>
      </Section>

      <Dialog
        open={dialogOpen}
        title="Confirm action"
        onClose={() => setDialogOpen(false)}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDialogOpen(false)}
            >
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
        <p className="m-0">
          Dialogs stay centred at max 440 px with the primary action on the
          right.
        </p>
      </Dialog>
    </div>
  );
}
