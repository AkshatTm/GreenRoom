import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Lock, Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { api, isWeb, type FocusDone, type SessionDetail } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { DeleteSessionButton } from "@/components/session/DeleteSessionButton";
import { JobNotice } from "@/components/review/JobNotice";
import { WaveformCanvas } from "@/components/review/WaveformCanvas";
import {
  Button,
  ChecklistRow,
  EmptyState,
  Kbd,
  NotesGroup,
  PillarHeader,
  RedFlagList,
  Stage,
  StepperRail,
  type StepperItem,
} from "@/components/ui";
import {
  allChecklistItems,
  itemIdsForPass,
  passDefinition,
  passOrder,
  type PassId,
} from "@/lib/config";
import { resolveStreamedDuration } from "@/lib/media";
import { groupItemsByPillar } from "@/lib/review-helpers";
import { isPassUnlocked, nextStep, playerModeFor } from "@/lib/review-flow";
import { findUnrated, selfScore, type Ratings } from "@/lib/scoring";
import { formatClock } from "@/lib/timer";

type ActiveTab = PassId | "focus";

const passLabels: Record<PassId, string> = {
  audio: "Audio only",
  video: "Video only",
  both: "Both",
};

type PassDraft = {
  ratings: Ratings;
  redFlags: string[];
  notesByPillar: Record<string, string>;
};

const focusOptions: Array<{ value: "yes" | "partly" | "no"; label: string }> = [
  { value: "yes", label: "Yes" },
  { value: "partly", label: "Partly" },
  { value: "no", label: "No" },
];

export function ReviewScreen() {
  const { id } = useParams<{ id: string }>();
  return <ReviewSession key={id} id={id} />;
}

function ReviewSession({ id }: { id: string | undefined }) {
  const navigate = useNavigate();
  const { showToast, rubric } = useAppContext();
  const thresholds = rubric.thresholds;

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [autoFlags, setAutoFlags] = useState<Record<string, boolean | null>>({});
  const [activeTab, setActiveTab] = useState<ActiveTab>("audio");
  const [ratings, setRatings] = useState<Ratings>({});
  const [redFlags, setRedFlags] = useState<string[]>([]);
  const [notesByPillar, setNotesByPillar] = useState<Record<string, string>>({});
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [unratedIds, setUnratedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const tabFocusRef = useRef(false);
  const draftsRef = useRef<Partial<Record<PassId, PassDraft>>>({});

  const [focusAnswer, setFocusAnswer] = useState<"yes" | "partly" | "no">("yes");
  const [focusNote, setFocusNote] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);

  const syncFormForTab = useCallback((detail: SessionDetail, tab: ActiveTab) => {
    setUnratedIds([]);
    setFocusedIndex(0);
    setExpandedId(null);
    if (tab === "focus") return;
    const existing = draftsRef.current[tab] ?? detail.reviews.find((r) => r.pass === tab);
    setRatings(existing ? { ...existing.ratings } : {});
    setRedFlags(existing ? [...existing.redFlags] : []);
    setNotesByPillar(existing ? { ...existing.notesByPillar } : {});
  }, []);

  const loadSession = useCallback(async () => {
    if (!id) return;
    try {
      const detail = await api.getSession(id);
      setSession(detail);
      setDuration(detail.recordingDurationMs / 1000);
      setFocusAnswer(
        detail.focusDone === "no" || detail.focusDone === "partly" ? detail.focusDone : "yes",
      );
      setFocusNote(detail.focusNote ?? "");
      const completed = detail.reviews.map((r) => r.pass);
      const next = nextStep(completed, detail.focusDone !== null);
      const tab: ActiveTab = next === "done" ? "both" : next;
      setActiveTab(tab);
      syncFormForTab(detail, tab);
    } catch {
      setLoadFailed(true);
    }
  }, [id, syncFormForTab]);

  const refreshSession = useCallback(async () => {
    if (!id) return;
    try {
      setSession(await api.getSession(id));
    } catch {
      return;
    }
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSession();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSession]);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;
    async function subscribe() {
      const stop = await api.onJobUpdate((event) => {
        if (event.sessionId !== id) return;
        setSession((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            job: prev.job
              ? {
                  ...prev.job,
                  state: event.state,
                  progress: event.progress ?? prev.job.progress,
                  etaSeconds: event.etaSeconds ?? prev.job.etaSeconds,
                  errorMessage: event.errorMessage ?? prev.job.errorMessage,
                }
              : null,
          };
        });
        if (event.state === "done") void refreshSession();
      });
      if (cancelled) stop();
      else unlisten = stop;
    }
    void subscribe();
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, [id, refreshSession]);

  const completedPasses = useMemo(
    () => (session ? session.reviews.map((r) => r.pass) : []),
    [session],
  );
  const isRevealed = Boolean(session?.transcriptRevealedAt);

  useEffect(() => {
    if (!id || !isRevealed) {
      return;
    }
    let cancelled = false;
    void api
      .getResults(id)
      .then((res) => {
        if (cancelled || !res.computed) return;
        setAutoFlags({
          "RF-C4": res.computed.auto_flags.rf_c4,
          "RF-C5": res.computed.auto_flags.rf_c5,
        });
      })
      .catch(() => {
        if (!cancelled) setAutoFlags({});
      });
    return () => {
      cancelled = true;
    };
  }, [id, isRevealed, session?.job?.state]);
  const focusTargetSet = useMemo(
    () => new Set(session?.previousFocusItemIds ?? []),
    [session?.previousFocusItemIds],
  );
  const itemsById = useMemo(
    () => new Map(allChecklistItems(rubric.checklists).map((item) => [item.id, item])),
    [rubric.checklists],
  );

  const activePassDef =
    activeTab !== "focus" ? passDefinition(activeTab, rubric.checklists) : null;
  const activeItemIds = useMemo(
    () => (activeTab !== "focus" ? itemIdsForPass(activeTab, rubric.checklists) : []),
    [activeTab, rubric.checklists],
  );
  const pillarGroups = useMemo(
    () =>
      activePassDef
        ? groupItemsByPillar(activePassDef.items, rubric.checklists.pillars)
        : [],
    [activePassDef, rubric.checklists.pillars],
  );
  const playerMode =
    activeTab !== "focus"
      ? playerModeFor(activeTab)
      : { videoHidden: false, videoMuted: false };

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = playerMode.videoMuted;
    el.playbackRate = speed;
  }, [playerMode.videoMuted, speed]);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  }, []);

  const seekTo = useCallback(
    (seconds: number) => {
      const clamped = Math.max(0, Math.min(duration || 0, seconds));
      const el = videoRef.current;
      if (el && Number.isFinite(el.duration)) {
        el.currentTime = clamped;
      }
      setCurrentTime(clamped);
    },
    [duration],
  );

  const goToItem = useCallback(
    (index: number) => {
      setFocusedIndex(index);
      const row = document.querySelector<HTMLElement>(
        `[data-item-id="${activeItemIds[index]}"]`,
      );
      row?.querySelector<HTMLElement>('[role="radiogroup"]')?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest" });
    },
    [activeItemIds],
  );

  useEffect(() => {
    const onPointerDown = () => {
      tabFocusRef.current = false;
    };
    const onTab = (event: KeyboardEvent) => {
      if (event.key === "Tab") tabFocusRef.current = true;
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onTab, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onTab, true);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('[role="dialog"]')) return;
      if (event.altKey && event.key.toLowerCase() === "p") {
        event.preventDefault();
        togglePlay();
        return;
      }
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        seekTo(currentTime - thresholds.seek_step_seconds);
        return;
      }
      if (event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        seekTo(currentTime + thresholds.seek_step_seconds);
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const isCheckbox =
        target instanceof HTMLInputElement && target.type === "checkbox";
      const inText =
        target !== null &&
        (target.tagName === "TEXTAREA" ||
          (target.tagName === "INPUT" && !isCheckbox));
      if (inText) return;

      if (event.key === " " && target?.tagName === "BUTTON" && tabFocusRef.current) return;

      if (event.key === " " && !isCheckbox) {
        event.preventDefault();
        togglePlay();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        seekTo(currentTime - thresholds.seek_step_seconds);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        seekTo(currentTime + thresholds.seek_step_seconds);
        return;
      }
      if (activeTab === "focus") return;
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const step = event.key === "ArrowUp" ? -1 : 1;
        goToItem(Math.max(0, Math.min(activeItemIds.length - 1, focusedIndex + step)));
        return;
      }
      if (event.key.toLowerCase() === "d") {
        event.preventDefault();
        const itemId = activeItemIds[focusedIndex];
        if (itemId) {
          setExpandedId((prev) => (prev === itemId ? null : itemId));
        }
        return;
      }
      if (!isRevealed && (event.key === "0" || event.key === "1" || event.key === "2")) {
        event.preventDefault();
        const itemId = activeItemIds[focusedIndex];
        if (itemId) {
          const val = Number(event.key);
          setRatings((prev) => ({ ...prev, [itemId]: val }));
          setUnratedIds((prev) => prev.filter((u) => u !== itemId));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeTab,
    activeItemIds,
    focusedIndex,
    currentTime,
    isRevealed,
    goToItem,
    seekTo,
    togglePlay,
    thresholds.seek_step_seconds,
  ]);

  if (loadFailed) {
    return (
      <EmptyState
        message="This session could not be opened."
        action={<Button onClick={() => navigate("/history")}>Go to history</Button>}
      />
    );
  }

  if (!session) {
    return (
      <div role="status" aria-label="Loading session" className="flex flex-col gap-6">
        <div className="h-8 w-2/3 rounded-control bg-surface-1" />
        <div className="h-12 rounded-control bg-surface-1" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="aspect-video rounded-stage bg-surface-1" />
          <div className="h-[360px] rounded-panel bg-surface-1" />
        </div>
      </div>
    );
  }

  const stepperItems: StepperItem[] = [
    ...passOrder.map((pass) => {
      const saved = session.reviews.find((r) => r.pass === pass);
      const unlocked = isPassUnlocked(pass, completedPasses);
      let state: StepperItem["state"] = "locked";
      if (activeTab === pass) state = "current";
      else if (saved) state = "done";
      else if (unlocked) state = "available";
      return {
        id: pass,
        label: passLabels[pass],
        subtitle: saved ? `${saved.selfScore}/100` : "Not started",
        state,
      };
    }),
    {
      id: "focus",
      label: "Focus check",
      subtitle:
        session.focusDone !== null
          ? session.focusDone === "skipped"
            ? "Skipped"
            : session.focusDone === "yes"
              ? "Yes"
              : session.focusDone === "partly"
                ? "Partly"
                : "No"
          : "Not started",
      state:
        activeTab === "focus"
          ? "current"
          : session.focusDone !== null
            ? "done"
            : completedPasses.length === 3
              ? "available"
              : "locked",
    },
  ];

  const handleSavePass = async () => {
    if (activeTab === "focus" || !id) return;
    const missing = findUnrated(activeItemIds, ratings);
    if (missing.length > 0) {
      setUnratedIds(missing);
      const firstIdx = activeItemIds.indexOf(missing[0]);
      if (firstIdx >= 0) goToItem(firstIdx);
      return;
    }
    setSaving(true);
    try {
      const updated = await api.saveReview(id, activeTab, ratings, redFlags, notesByPillar);
      delete draftsRef.current[activeTab];
      if (updated.transcriptRevealedAt) draftsRef.current = {};
      setSession(updated);
      showToast(activeTab === "both" ? "Results revealed" : "Pass saved");
      const next = nextStep(
        updated.reviews.map((r) => r.pass),
        updated.focusDone !== null,
      );
      if (next !== "done") {
        setActiveTab(next);
        syncFormForTab(updated, next);
      } else {
        navigate(`/summary/${id}`);
      }
    } catch {
      showToast("Could not save this pass. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFocus = async () => {
    if (!id) return;
    setSaving(true);
    try {
      const doneValue: FocusDone = session.previousFocus ? focusAnswer : "skipped";
      await api.saveFocusCheck(id, doneValue, session.previousFocus ? focusNote : "");
      showToast("Review complete");
      navigate(`/summary/${id}`);
    } catch {
      showToast("Could not save the focus check. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const toggleRedFlag = (flagId: string) => {
    if (isRevealed) return;
    setRedFlags((prev) =>
      prev.includes(flagId) ? prev.filter((x) => x !== flagId) : [...prev, flagId],
    );
  };

  const selectTab = (next: ActiveTab) => {
    if (next === activeTab) return;
    if (activeTab !== "focus" && !isRevealed) {
      draftsRef.current[activeTab] = { ratings, redFlags, notesByPillar };
    }
    setActiveTab(next);
    syncFormForTab(session, next);
  };

  const retry = async () => {
    try {
      await api.retryProcessing(session.id);
      await refreshSession();
    } catch {
      showToast("Could not retry. Try again.");
    }
  };

  const seekStep = thresholds.seek_step_seconds;
  const mediaSrc = session.recordingAbsPath ? api.resolveMediaUrl(session.recordingAbsPath) : "";
  const ratedCount = activeItemIds.filter((itemId) => ratings[itemId] !== undefined).length;
  const liveScore = activeItemIds.length > 0 ? selfScore(ratings, activeItemIds) : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-[240px]">
          <div className="tabular-nums flex gap-3 text-[13px] text-text-muted">
            <span>Session #{session.sessionNumber}</span>
            {session.topicId && <span className="text-text-faint">{session.topicId}</span>}
          </div>
          <h1
            title={session.topic}
            className="m-0 mt-1 line-clamp-3 text-[24px] leading-tight font-semibold break-words text-text md:text-[28px]"
          >
            {session.topic}
          </h1>
        </div>
        <div className="flex items-center gap-2">
        <DeleteSessionButton session={session} onDeleted={() => navigate("/", { replace: true })} />
        {isRevealed && session.focusDone !== null && (
          <Button
            variant="primary"
            className="max-md:h-10"
            size="sm"
            onClick={() => navigate(`/summary/${session.id}`)}
          >
            Open summary
          </Button>
        )}
        </div>
      </div>

      <JobNotice job={session.job} onRetry={() => void retry()} />

      <StepperRail items={stepperItems} onSelect={(tabId) => selectTab(tabId as ActiveTab)} />

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="flex min-w-0 flex-col gap-3">
          <Stage className="aspect-video w-full">
            <video
              ref={videoRef}
              src={mediaSrc || undefined}
              muted={playerMode.videoMuted}
              playsInline
              onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              onLoadedMetadata={(event) => {
                event.currentTarget.playbackRate = speed;
                resolveStreamedDuration(event.currentTarget);
              }}
              onDurationChange={(event) => {
                if (Number.isFinite(event.currentTarget.duration)) {
                  setDuration(event.currentTarget.duration);
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              className={`h-full w-full object-contain ${playerMode.videoHidden ? "hidden" : "block"}`}
            />
            {playerMode.videoHidden && session.recordingAbsPath && (
              <div className="flex h-full w-full flex-col gap-2 bg-bg p-4">
                <div className="text-[13px] text-text-muted">Video is hidden for this pass</div>
                <WaveformCanvas
                  peaks={session.peaks}
                  currentTime={currentTime}
                  duration={duration}
                  onSeek={seekTo}
                />
              </div>
            )}
            {!mediaSrc && (!playerMode.videoHidden || !session.recordingAbsPath) && (
              <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-[14px] text-text-muted">
                {session.recordingAbsPath
                  ? "No video preview for this recording"
                  : "The recording is on the device that made it. The review is here."}
              </div>
            )}
          </Stage>

          <input
            type="range"
            aria-label="Seek recording"
            aria-valuetext={`${formatClock(currentTime)} of ${formatClock(duration)}`}
            min={0}
            max={Math.max(1, duration)}
            step={0.1}
            value={currentTime}
            onChange={(event) => seekTo(Number(event.target.value))}
            className="h-10 w-full cursor-pointer accent-cue md:h-5"
          />

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex items-center gap-1">
              <Button className="w-[96px] max-md:h-10" size="sm" onClick={togglePlay}>
                <span className="inline-flex items-center gap-2">
                  {isPlaying ? (
                    <Pause aria-hidden="true" size={16} strokeWidth={1.8} />
                  ) : (
                    <Play aria-hidden="true" size={16} strokeWidth={1.8} />
                  )}
                  {isPlaying ? "Pause" : "Play"}
                </span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="px-2 max-md:h-10"
                aria-label={`Back ${seekStep} seconds`}
                onClick={() => seekTo(currentTime - seekStep)}
              >
                <span className="inline-flex items-center gap-1">
                  <RotateCcw aria-hidden="true" size={16} strokeWidth={1.8} />
                  {seekStep} s
                </span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="px-2 max-md:h-10"
                aria-label={`Forward ${seekStep} seconds`}
                onClick={() => seekTo(currentTime + seekStep)}
              >
                <span className="inline-flex items-center gap-1">
                  <RotateCw aria-hidden="true" size={16} strokeWidth={1.8} />
                  {seekStep} s
                </span>
              </Button>
            </div>
            <div className="tabular-nums text-[13px] text-text-muted">
              {formatClock(currentTime)} / {formatClock(duration)}
            </div>
            <div role="group" aria-label="Playback speed" className="flex items-center gap-1">
              {thresholds.playback_speeds.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={speed === s}
                  onClick={() => setSpeed(s)}
                  className={`tabular-nums h-10 min-w-10 cursor-pointer rounded-control border-0 px-2 text-[12px] font-medium md:h-8 ${
                    speed === s
                      ? "bg-surface-3 text-text"
                      : "bg-transparent text-text-muted hover:bg-surface-2 hover:text-text"
                  }`}
                >
                  {s}×
                </button>
              ))}
            </div>
          </div>

          <dl className="m-0 mt-3 hidden flex-wrap gap-x-5 gap-y-2 text-[12px] text-text-faint md:flex">
            {[
              { keys: ["Space"], text: "Play or pause" },
              { keys: ["←", "→"], text: `Seek ${seekStep} s` },
              { keys: ["↑", "↓"], text: "Choose item" },
              { keys: ["0", "1", "2"], text: "Rate" },
              { keys: ["D"], text: "Details" },
              { keys: ["Alt", "T"], text: "Timestamp in notes" },
            ].map((hint) => (
              <div key={hint.text} className="flex items-center gap-1.5">
                <dt className="flex gap-1">
                  {hint.keys.map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </dt>
                <dd className="m-0">{hint.text}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex min-w-0 flex-col overflow-hidden rounded-panel border border-border bg-surface-1 lg:max-h-[max(440px,calc(100dvh-196px))]">
          {activeTab === "focus" ? (
            <div className="flex min-h-0 flex-col gap-6 overflow-y-auto p-6">
              <h2 className="m-0 text-[20px] font-semibold text-text">Focus check</h2>
              {session.previousFocus ? (
                <>
                  <div>
                    <div className="text-[13px] text-text-muted">Yesterday's focus</div>
                    <p className="mt-1 mb-0 text-[16px] break-words text-text">
                      {session.previousFocus}
                    </p>
                    {session.previousFocusItemIds.length > 0 && (
                      <ul className="m-0 mt-3 flex list-none flex-col gap-1 p-0 text-[13px] text-text-muted">
                        {session.previousFocusItemIds.map((itemId) => (
                          <li key={itemId} className="flex gap-2.5">
                            <span className="tabular-nums w-7 shrink-0 text-text-faint">
                              {itemId}
                            </span>
                            <span>{itemsById.get(itemId)?.label ?? itemId}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div role="group" aria-label="Did you meet your focus?" className="grid grid-cols-3 gap-2">
                    {focusOptions.map((option) => (
                      <Button
                        key={option.value}
                        variant={focusAnswer === option.value ? "primary" : "secondary"}
                        aria-pressed={focusAnswer === option.value}
                        onClick={() => setFocusAnswer(option.value)}
                      >
                        {option.label}
                      </Button>
                    ))}
                  </div>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-medium text-text-muted">Note (optional)</span>
                    <textarea
                      value={focusNote}
                      onChange={(event) => setFocusNote(event.target.value)}
                      placeholder="What worked or still slipped?"
                      rows={3}
                      className="resize-none rounded-control border border-border bg-bg p-3 text-[14px] text-text placeholder:text-text-faint"
                    />
                  </label>
                </>
              ) : (
                <p className="m-0 text-[14px] text-text-muted">No focus from last time.</p>
              )}

              <Button variant="primary" loading={saving} onClick={() => void handleSaveFocus()}>
                Finish review
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1 border-b border-border px-4 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="m-0 text-[16px] font-semibold text-text">
                    {activePassDef?.title.replace(" \u2014 ", ": ")}
                  </h2>
                  <div className="tabular-nums flex gap-3 text-[12px] text-text-muted">
                    <span>
                      {ratedCount}/{activeItemIds.length} rated
                    </span>
                    <span className="text-text">{liveScore}/100</span>
                  </div>
                </div>
                {activePassDef?.instruction && (
                  <div className="text-[13px] text-text-muted">{activePassDef.instruction}</div>
                )}
                <div className="text-[12px] text-text-faint">
                  If unsure between two ratings, pick the lower one.
                </div>
              </div>

              <div key={activeTab} className="min-h-0 flex-1 overflow-y-auto">
                {pillarGroups.map((group) => {
                  const groupRated = group.items.filter(
                    (i) => ratings[i.id] !== undefined,
                  ).length;
                  return (
                    <div key={group.pillar.id}>
                      <PillarHeader
                        icon={group.pillar.icon}
                        label={group.pillar.label}
                        rated={groupRated}
                        total={group.items.length}
                      />
                      {group.items.map((item) => {
                        const flatIdx = activeItemIds.indexOf(item.id);
                        return (
                          <ChecklistRow
                            key={item.id}
                            id={item.id}
                            label={item.label}
                            check={item.check}
                            anchor0={item.anchor_0}
                            anchor2={item.anchor_2}
                            value={ratings[item.id]}
                            focused={flatIdx === focusedIndex}
                            expanded={expandedId === item.id}
                            isFocusTarget={focusTargetSet.has(item.id)}
                            unratedError={unratedIds.includes(item.id)}
                            disabled={isRevealed}
                            onFocus={() => setFocusedIndex(flatIdx)}
                            onToggleExpand={() =>
                              setExpandedId((prev) => (prev === item.id ? null : item.id))
                            }
                            onChange={(val) => {
                              setRatings((prev) => ({ ...prev, [item.id]: val }));
                              setUnratedIds((prev) => prev.filter((u) => u !== item.id));
                            }}
                          />
                        );
                      })}
                    </div>
                  );
                })}

                {activePassDef && (
                  <RedFlagList
                    flags={
                      isWeb
                        ? activePassDef.red_flags.filter((flag) => flag.auto === null)
                        : activePassDef.red_flags
                    }
                    checked={redFlags}
                    autoValues={isRevealed ? autoFlags : {}}
                    revealed={isRevealed}
                    disabled={isRevealed}
                    onToggle={toggleRedFlag}
                  />
                )}

                {activePassDef && (
                  <NotesGroup
                    pillars={activePassDef.notes}
                    values={notesByPillar}
                    currentTimeSeconds={currentTime}
                    disabled={isRevealed}
                    onChange={(pillar, text) =>
                      setNotesByPillar((prev) => ({ ...prev, [pillar]: text }))
                    }
                  />
                )}
              </div>

              <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
                {isRevealed ? (
                  <div className="flex items-center gap-2 text-[13px] text-text-muted">
                    <Lock aria-hidden="true" size={16} strokeWidth={1.8} />
                    Locked after results were revealed
                  </div>
                ) : (
                  <>
                    {unratedIds.length > 0 && (
                      <div role="alert" className="text-[13px] text-tally">
                        {unratedIds.length} {unratedIds.length === 1 ? "item" : "items"} still to
                        rate
                      </div>
                    )}
                    <Button
                      variant="primary"
                      loading={saving}
                      onClick={() => void handleSavePass()}
                      className="w-full"
                    >
                      {activeTab === "both" ? "Save and reveal results" : "Save and continue"}
                    </Button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
