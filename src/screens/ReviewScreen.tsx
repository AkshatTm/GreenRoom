import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api, type FocusDone, type SessionDetail } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { WaveformCanvas } from "@/components/review/WaveformCanvas";
import {
  Button,
  ChecklistRow,
  Panel,
  Stage,
  StatusChip,
  StepperRail,
  type StepperItem,
} from "@/components/ui";
import {
  itemIdsForPass,
  passDefinition,
  passOrder,
  thresholds,
  type PassId,
} from "@/lib/config";
import { isPassUnlocked, nextStep, playerModeFor } from "@/lib/review-flow";
import { findUnrated, selfScore, type Ratings } from "@/lib/scoring";
import { formatClock } from "@/lib/timer";

type ActiveTab = PassId | "focus";

const passIcons: Record<PassId, string> = {
  audio: "🎧 Audio only",
  video: "🎥 Video only",
  both: "🎬 Both",
};

export function ReviewScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useAppContext();

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("audio");
  const [ratings, setRatings] = useState<Ratings>({});
  const [notes, setNotes] = useState("");
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [unratedIds, setUnratedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [focusAnswer, setFocusAnswer] = useState<"yes" | "no">("yes");
  const [focusNote, setFocusNote] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);

  const syncFormForTab = useCallback((detail: SessionDetail, tab: ActiveTab) => {
    if (tab === "focus") {
      setFocusAnswer(detail.focusDone === "no" ? "no" : "yes");
      setFocusNote(detail.focusNote ?? "");
      return;
    }
    const existing = detail.reviews.find((r) => r.pass === tab);
    setRatings(existing ? { ...existing.ratings } : {});
    setNotes(existing ? existing.notes : "");
    setUnratedIds([]);
    setFocusedIndex(0);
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
  const activePassDef = activeTab !== "focus" ? passDefinition(activeTab) : null;
  const activeItemIds = useMemo(
    () => (activeTab !== "focus" ? itemIdsForPass(activeTab) : []),
    [activeTab],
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
      const target = event.target as HTMLElement | null;
      const inText = target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT");
      if (inText) return;

      if (event.key === " ") {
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
  }, [activeTab, activeItemIds, focusedIndex, currentTime, isRevealed, seekTo, togglePlay]);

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
      const updated = await api.saveReview(id, activeTab, ratings, [], {});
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

  const mediaSrc = session.recordingAbsPath ? api.resolveMediaUrl(session.recordingAbsPath) : "";
  const ratedCount = activeItemIds.filter((itemId) => ratings[itemId] !== undefined).length;
  const liveScore =
    activeItemIds.length > 0 ? selfScore(ratings, activeItemIds) : 100;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="tabular-nums text-[12px] font-medium text-text-muted">
            Session #{session.sessionNumber}
          </div>
          <h1 className="m-0 truncate text-[28px] font-semibold leading-tight text-text">
            {session.topic}
          </h1>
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
          {isRevealed && (
            <Button variant="secondary" size="sm" onClick={() => navigate(`/summary/${session.id}`)}>
              Open summary
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-[164px_minmax(220px,1fr)_364px] items-start gap-4 xl:grid-cols-[200px_minmax(0,1fr)_400px] xl:gap-5">
        <StepperRail
          items={stepperItems}
          onSelect={(tabId) => {
            const nextTab = tabId as ActiveTab;
            setActiveTab(nextTab);
            syncFormForTab(session, nextTab);
          }}
        />

        <div className="flex min-w-0 flex-col gap-3">
          <Stage className="aspect-video w-full">
            <video
              ref={videoRef}
              src={mediaSrc || undefined}
              playsInline
              muted={playerMode.videoMuted}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              onLoadedMetadata={(event) => {
                if (Number.isFinite(event.currentTarget.duration)) {
                  setDuration(event.currentTarget.duration);
                }
              }}
              className={
                playerMode.videoHidden
                  ? "sr-only"
                  : "block h-full w-full object-contain"
              }
            />
            {playerMode.videoHidden && (
              <WaveformCanvas
                peaks={session.peaks}
                currentTime={currentTime}
                duration={duration}
                onSeek={seekTo}
              />
            )}
            {!playerMode.videoHidden && !mediaSrc && (
              <div className="absolute inset-0 flex items-center justify-center text-[14px] text-text-muted">
                Mock recording preview (no local video file)
              </div>
            )}
          </Stage>

          <Panel compact className="flex flex-col gap-3">
            <input
              type="range"
              aria-label="Seek recording"
              min={0}
              max={Math.max(1, duration)}
              step={0.1}
              value={Math.min(currentTime, duration || 1)}
              onChange={(event) => seekTo(Number(event.target.value))}
              className="w-full accent-cue"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Button variant="secondary" size="sm" onClick={togglePlay}>
                  {isPlaying ? "Pause" : "Play"}
                </Button>
                <span className="tabular-nums text-[13px] text-text-muted">
                  {formatClock(currentTime)} / {formatClock(duration)}
                </span>
              </div>
              <div className="inline-flex items-center gap-1 rounded-control border border-border bg-bg p-0.5">
                {thresholds.playback_speeds.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setSpeed(rate)}
                    className={`tabular-nums h-7 cursor-pointer rounded-control border-0 px-2 text-[12px] font-medium ${
                      speed === rate
                        ? "bg-surface-3 text-text"
                        : "bg-transparent text-text-muted hover:text-text"
                    }`}
                  >
                    {rate}×
                  </button>
                ))}
              </div>
            </div>
            <div className="text-[12px] text-text-faint">
              Space play/pause · ←/→ 5 s · ↑/↓ choose item · 0/1/2 rate
            </div>
          </Panel>
        </div>

        {activeTab === "focus" ? (
          <Panel className="flex flex-col gap-4">
            <h2 className="m-0 text-[20px] font-semibold text-text">Focus check</h2>
            {session.previousFocus ? (
              <>
                <div className="rounded-control border border-border bg-bg p-3 text-[14px] text-text">
                  {session.previousFocus}
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-medium text-text-muted">
                    Did you work on it?
                  </span>
                  <div className="inline-flex gap-2">
                    {(["yes", "no"] as const).map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => setFocusAnswer(choice)}
                        className={`h-9 flex-1 cursor-pointer rounded-control border text-[14px] font-medium ${
                          focusAnswer === choice
                            ? choice === "yes"
                              ? "border-done bg-done/16 text-text"
                              : "border-tally bg-tally/16 text-text"
                            : "border-border bg-surface-2 text-text-muted hover:text-text"
                        }`}
                      >
                        {choice === "yes" ? "Yes" : "No"}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-medium text-text-muted">Note</span>
                  <textarea
                    value={focusNote}
                    onChange={(event) => setFocusNote(event.target.value)}
                    placeholder="What happened when you tried it?"
                    rows={4}
                    className="rounded-control border border-border bg-bg p-3 text-[14px] text-text placeholder:text-text-faint"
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
              className="w-full"
            >
              Finish review
            </Button>
          </Panel>
        ) : (
          <Panel className="flex flex-col gap-4 p-0">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h2 className="m-0 text-[16px] font-semibold text-text">
                  {passIcons[activeTab]}
                </h2>
                <div className="tabular-nums text-[12px] text-text-muted">
                  {ratedCount}/{activeItemIds.length} rated
                </div>
              </div>
              <div className="tabular-nums text-[20px] font-semibold text-text">
                {liveScore}/100
              </div>
            </div>

            {isRevealed && (
              <div className="mx-5 rounded-control border border-border bg-surface-2 px-3 py-2 text-[12px] text-text-muted">
                Locked after results were revealed
              </div>
            )}

            <div className="max-h-[380px] overflow-y-auto">
              {(activePassDef?.items ?? []).map((item, idx) => (
                <ChecklistRow
                  key={item.id}
                  id={item.id}
                  label={item.label}
                  value={ratings[item.id]}
                  focused={focusedIndex === idx}
                  unratedError={unratedIds.includes(item.id)}
                  disabled={isRevealed}
                  onFocus={() => setFocusedIndex(idx)}
                  onChange={(val) => {
                    if (isRevealed) return;
                    setRatings((prev) => ({ ...prev, [item.id]: val }));
                    setUnratedIds((prev) => prev.filter((u) => u !== item.id));
                  }}
                />
              ))}
            </div>

            <div className="flex flex-col gap-3 border-t border-border px-5 py-4">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-text-muted">Pass notes</span>
                <textarea
                  value={notes}
                  disabled={isRevealed}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={3}
                  placeholder="Observations from this pass"
                  className="rounded-control border border-border bg-bg p-2.5 text-[14px] text-text placeholder:text-text-faint disabled:opacity-60"
                />
              </label>
              {!isRevealed && (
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
          </Panel>
        )}
      </div>
    </div>
  );
}
