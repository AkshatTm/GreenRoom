import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api, type FocusDone, type SessionDetail } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { WaveformCanvas } from "@/components/review/WaveformCanvas";
import {
  Button,
  ChecklistRow,
  NotesGroup,
  Panel,
  PillarHeader,
  RedFlagList,
  Stage,
  StatusChip,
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
import { groupItemsByPillar } from "@/lib/review-helpers";
import { isPassUnlocked, nextStep, playerModeFor } from "@/lib/review-flow";
import { findUnrated, selfScore, type Ratings } from "@/lib/scoring";
import { formatClock } from "@/lib/timer";

type ActiveTab = PassId | "focus";

const passIcons: Record<PassId, string> = {
  audio: "🎧 Audio only",
  video: "🎥 Video only",
  both: "🎬 Both",
};

const focusOptions: Array<{ value: "yes" | "partly" | "no"; label: string }> = [
  { value: "yes", label: "Yes" },
  { value: "partly", label: "Partly" },
  { value: "no", label: "No" },
];

export function ReviewScreen() {
  const { id } = useParams<{ id: string }>();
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

  const [focusAnswer, setFocusAnswer] = useState<"yes" | "partly" | "no">("yes");
  const [focusNote, setFocusNote] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);

  const syncFormForTab = useCallback((detail: SessionDetail, tab: ActiveTab) => {
    if (tab === "focus") {
      setFocusAnswer(
        detail.focusDone === "no"
          ? "no"
          : detail.focusDone === "partly"
            ? "partly"
            : "yes",
      );
      setFocusNote(detail.focusNote ?? "");
      return;
    }
    const existing = detail.reviews.find((r) => r.pass === tab);
    setRatings(existing ? { ...existing.ratings } : {});
    setRedFlags(existing ? [...existing.redFlags] : []);
    setNotesByPillar(existing ? { ...existing.notesByPillar } : {});
    setUnratedIds([]);
    setFocusedIndex(0);
    setExpandedId(null);
  }, []);

  const loadSession = useCallback(async () => {
    if (!id) return;
    const detail = await api.getSession(id);
    setSession(detail);
    setDuration(detail.recordingDurationMs / 1000);
    const completed = detail.reviews.map((r) => r.pass);
    const next = nextStep(completed, detail.focusDone !== null);
    const tab: ActiveTab = next === "done" ? "both" : next;
    setActiveTab(tab);
    syncFormForTab(detail, tab);
  }, [id, syncFormForTab]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSession();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSession]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    async function subscribe() {
      unlisten = await api.onJobUpdate((event) => {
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
      });
    }
    void subscribe();
    return () => {
      if (unlisten) unlisten();
    };
  }, [id]);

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
  }, [id, isRevealed]);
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

  useEffect(() => {
    if (activeTab === "focus") return;
    const onKeyDown = (event: KeyboardEvent) => {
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

      const target = event.target as HTMLElement | null;
      const isCheckbox =
        target instanceof HTMLInputElement && target.type === "checkbox";
      const inText =
        target !== null &&
        (target.tagName === "TEXTAREA" ||
          (target.tagName === "INPUT" && !isCheckbox));
      if (inText) return;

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
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setFocusedIndex((prev) => Math.max(0, prev - 1));
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setFocusedIndex((prev) => Math.min(activeItemIds.length - 1, prev + 1));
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
    seekTo,
    togglePlay,
    thresholds.seek_step_seconds,
  ]);

  if (!session) {
    return <div className="text-[14px] text-text-muted">Loading session…</div>;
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
        label: passIcons[pass],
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
      if (firstIdx >= 0) setFocusedIndex(firstIdx);
      return;
    }
    setSaving(true);
    try {
      const updated = await api.saveReview(id, activeTab, ratings, redFlags, notesByPillar);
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

  const mediaSrc = session.recordingAbsPath ? api.resolveMediaUrl(session.recordingAbsPath) : "";
  const ratedCount = activeItemIds.filter((itemId) => ratings[itemId] !== undefined).length;
  const liveScore = activeItemIds.length > 0 ? selfScore(ratings, activeItemIds) : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="tabular-nums text-[12px] font-medium text-text-muted">
            Session #{session.sessionNumber}
            {session.topicId ? ` · ${session.topicId}` : ""}
          </div>
          <h1 className="m-0 truncate text-[20px] font-semibold text-text">{session.topic}</h1>
        </div>
        <div className="flex items-center gap-3">
          {session.job && (
            <StatusChip
              state={session.job.state}
              progress={session.job.progress}
              etaSeconds={session.job.etaSeconds}
              onRetry={() => void api.retryProcessing(session.id)}
            />
          )}
          {isRevealed && session.focusDone !== null && (
            <Button variant="primary" size="sm" onClick={() => navigate(`/summary/${session.id}`)}>
              Open summary
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-[152px_minmax(220px,1fr)_396px] items-start gap-3 xl:grid-cols-[184px_minmax(0,1fr)_440px] xl:gap-5">
        <Panel compact>
          <StepperRail
            items={stepperItems}
            onSelect={(tabId) => {
              const next = tabId as ActiveTab;
              setActiveTab(next);
              syncFormForTab(session, next);
            }}
          />
        </Panel>

        <div className="flex min-w-0 flex-col gap-4">
          <Stage className="aspect-video w-full">
            <video
              ref={videoRef}
              src={mediaSrc || undefined}
              muted={playerMode.videoMuted}
              onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              onLoadedMetadata={(event) => {
                if (Number.isFinite(event.currentTarget.duration)) {
                  setDuration(event.currentTarget.duration);
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              className={`h-full w-full object-contain ${playerMode.videoHidden ? "hidden" : "block"}`}
            />
            {playerMode.videoHidden && (
              <div className="flex h-full w-full flex-col justify-center gap-2 bg-surface-1 p-4">
                <div className="truncate text-[12px] font-medium text-text-muted">
                  🎧 Audio only — video hidden for Pass 1
                </div>
                <WaveformCanvas
                  peaks={session.peaks}
                  currentTime={currentTime}
                  duration={duration}
                  onSeek={seekTo}
                />
              </div>
            )}
            {!mediaSrc && !playerMode.videoHidden && (
              <div className="flex h-full w-full items-center justify-center bg-surface-1 text-[14px] text-text-muted">
                {playerMode.videoMuted
                  ? "🎥 Video only (muted preview)"
                  : "🎬 Video + audio playback"}
              </div>
            )}
          </Stage>

          <Panel compact className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="secondary" size="sm" className="px-2.5" onClick={togglePlay}>
                  {isPlaying ? "Pause" : "Play"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2"
                  onClick={() => seekTo(currentTime - thresholds.seek_step_seconds)}
                >
                  −{thresholds.seek_step_seconds} s
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2"
                  onClick={() => seekTo(currentTime + thresholds.seek_step_seconds)}
                >
                  +{thresholds.seek_step_seconds} s
                </Button>
              </div>
              <div className="tabular-nums text-[12px] text-text-muted">
                {formatClock(currentTime)} / {formatClock(duration)}
              </div>
              <div className="flex items-center gap-1">
                {thresholds.playback_speeds.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSpeed(s)}
                    className={`tabular-nums h-7 cursor-pointer rounded-control border px-2 text-[12px] font-medium ${
                      speed === s
                        ? "border-cue bg-cue/16 text-text"
                        : "border-border bg-surface-2 text-text-muted hover:text-text"
                    }`}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>

            <input
              type="range"
              aria-label="Seek recording"
              min={0}
              max={Math.max(1, duration)}
              step={0.1}
              value={currentTime}
              onChange={(event) => seekTo(Number(event.target.value))}
              className="w-full accent-cue"
            />

            <div className="text-[12px] text-text-faint">
              Alt+P play/pause · ←/→ 5 s · ↑/↓ choose item · 0/1/2 rate · D details · Alt+T timestamp
            </div>
          </Panel>
        </div>

        <Panel className="flex max-h-[calc(100vh-148px)] flex-col overflow-hidden p-0">
          {activeTab === "focus" ? (
            <div className="flex flex-col gap-4 p-6">
              <h2 className="m-0 text-[20px] font-semibold text-text">Focus check</h2>
              {session.previousFocus ? (
                <>
                  <div className="rounded-control border border-border bg-bg p-3 text-[14px] text-text">
                    <div className="text-[12px] font-medium text-text-muted">
                      Yesterday's focus
                    </div>
                    <div className="mt-1">{session.previousFocus}</div>
                    {session.previousFocusItemIds.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {session.previousFocusItemIds.map((itemId) => {
                          const def = itemsById.get(itemId);
                          return (
                            <span
                              key={itemId}
                              className="inline-flex h-6 items-center gap-1.5 rounded-pill border border-cue/60 bg-cue/16 px-2 text-[12px] font-medium text-text"
                            >
                              <span className="tabular-nums text-cue">{itemId}</span>
                              <span>{def?.label ?? itemId}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {focusOptions.map((option) => (
                      <Button
                        key={option.value}
                        variant={focusAnswer === option.value ? "primary" : "secondary"}
                        size="sm"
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

              <Button
                variant="primary"
                loading={saving}
                onClick={() => void handleSaveFocus()}
              >
                Finish review
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1 border-b border-border px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[16px] font-semibold text-text">
                    {activePassDef?.title}
                  </div>
                  <div className="tabular-nums text-[12px] text-text-muted">
                    {ratedCount}/{activeItemIds.length} rated · {liveScore}/100
                  </div>
                </div>
                {activePassDef?.instruction && (
                  <div className="text-[12px] text-text-muted">{activePassDef.instruction}</div>
                )}
                <div className="text-[12px] text-text-faint">
                  If unsure between two ratings, pick the lower one.
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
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
                    flags={activePassDef.red_flags}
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

              <div className="border-t border-border px-4 py-3">
                {isRevealed ? (
                  <div className="text-[12px] text-text-muted">
                    Locked after results were revealed
                  </div>
                ) : (
                  <Button
                    variant="primary"
                    loading={saving}
                    onClick={() => void handleSavePass()}
                    className="w-full"
                  >
                    {activeTab === "both" ? "Save and reveal results" : "Save and continue"}
                  </Button>
                )}
              </div>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
