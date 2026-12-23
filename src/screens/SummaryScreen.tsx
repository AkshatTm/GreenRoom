import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api, type SessionDetail, type SessionResults } from "@/api";
import { useAppContext } from "@/components/AppContext";
import {
  Button,
  EmptyState,
  ItemMultiSelect,
  MetricTile,
  Panel,
  Stage,
  StatusChip,
  TranscriptLine,
} from "@/components/ui";
import { allChecklistItems } from "@/lib/config";
import { formatDurationSeconds, formatOneDecimal } from "@/lib/format";
import { groupWordsIntoLines } from "@/lib/transcript-decorate";

export function SummaryScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast, rubric } = useAppContext();

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [results, setResults] = useState<SessionResults | null>(null);
  const [locked, setLocked] = useState(false);
  const [nextFocus, setNextFocus] = useState("");
  const [nextFocusItemIds, setNextFocusItemIds] = useState<string[]>([]);
  const [savingFocus, setSavingFocus] = useState(false);
  const [exportingPack, setExportingPack] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);

  const loadData = useCallback(async () => {
    if (!id) return;
    const detail = await api.getSession(id);
    setSession(detail);
    setNextFocus(detail.nextFocus ?? "");
    setNextFocusItemIds(detail.nextFocusItemIds ?? []);
    if (!detail.transcriptRevealedAt) {
      setLocked(true);
      setResults(null);
      return;
    }
    setLocked(false);
    try {
      const res = await api.getResults(id);
      setResults(res);
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "locked") {
        setLocked(true);
      }
      setResults(null);
    }
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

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
        if (event.state === "done") {
          void loadData();
        }
      });
    }
    void subscribe();
    return () => {
      if (unlisten) unlisten();
    };
  }, [id, loadData]);

  const lines = useMemo(
    () => (results ? groupWordsIntoLines(results.words, results.segments) : []),
    [results],
  );
  const allItems = useMemo(
    () => allChecklistItems(rubric.checklists),
    [rubric.checklists],
  );

  const handleSeek = (seconds: number) => {
    const el = videoRef.current;
    if (el && Number.isFinite(el.duration)) {
      el.currentTime = seconds;
      void el.play().catch(() => undefined);
    }
    setCurrentTime(seconds);
  };

  if (!session) {
    return <div className="text-[14px] text-text-muted">Loading summary…</div>;
  }

  if (locked) {
    return (
      <EmptyState
        message="Finish Pass 3 of self-review to reveal your transcript and metrics."
        action={
          <Button variant="primary" onClick={() => navigate(`/review/${session.id}`)}>
            Continue review
          </Button>
        }
      />
    );
  }

  const isLegacy = session.schemeVersion === 0;
  const m = results?.metrics;
  const computed = results?.computed ?? m?.computed ?? null;
  const manualPct = results?.manualPct ?? null;
  const metricsLoading = !m && session.job?.state !== "error";
  const mediaSrc = session.recordingAbsPath ? api.resolveMediaUrl(session.recordingAbsPath) : "";

  const audioPass = session.reviews.find((r) => r.pass === "audio");
  const videoPass = session.reviews.find((r) => r.pass === "video");
  const bothPass = session.reviews.find((r) => r.pass === "both");

  const handleSaveFocus = async () => {
    setSavingFocus(true);
    try {
      const updated = await api.setNextFocus(session.id, nextFocus, nextFocusItemIds);
      setSession(updated);
      showToast("Focus saved");
    } finally {
      setSavingFocus(false);
    }
  };

  const handleSavePack = async () => {
    setExportingPack(true);
    try {
      const res = await api.saveEvaluatorPack(session.id);
      if (res) {
        showToast("Evaluator pack saved", {
          label: "Open folder",
          onClick: () => void api.openPackFolder(),
        });
      }
    } finally {
      setExportingPack(false);
    }
  };

  const handleCopyReport = async () => {
    await api.copyReport(session.id);
    showToast("Report copied");
  };

  const handleSaveReportAs = async () => {
    const savedPath = await api.saveReportAs(session.id);
    if (savedPath) showToast("Report saved");
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="tabular-nums flex flex-wrap items-center gap-3 text-[12px] font-medium text-text-muted">
            <span>Session #{session.sessionNumber}</span>
            <span>{session.localDate}</span>
            <span>{session.topicCategory}</span>
            {session.topicId && <span className="text-text-faint">{session.topicId}</span>}
            {isLegacy && (
              <span className="rounded-pill border border-border-strong bg-surface-2 px-2 py-0.5 text-[11px] text-text-faint">
                Legacy
              </span>
            )}
          </div>
          <h1 className="m-0 mt-1 text-[28px] font-semibold leading-tight text-text">
            {session.topic}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {session.job && session.job.state !== "done" && (
            <StatusChip
              state={session.job.state}
              progress={session.job.progress}
              etaSeconds={session.job.etaSeconds}
              onRetry={() => void api.retryProcessing(session.id)}
            />
          )}
        </div>
      </div>

      {computed?.no_speech_detected && (
        <div className="rounded-control border border-amber bg-surface-2 px-4 py-2.5 text-[14px] text-amber">
          No speech detected. Check the mic and the transcript.
        </div>
      )}

      {session.marksInvalid && (
        <div className="rounded-control border border-amber bg-surface-2 px-4 py-2.5 text-[13px] text-amber">
          Marks were out of order. Intro and conclusion durations are excluded.
        </div>
      )}

      {results?.cpuFallbackNotice && (
        <div className="rounded-control border border-amber bg-surface-2 px-4 py-2.5 text-[13px] text-amber">
          Transcribed on CPU (GPU ran out of memory)
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile
          label="Words per minute"
          value={formatOneDecimal(m?.wpm_overall)}
          unit="WPM"
          loading={metricsLoading}
        />
        <MetricTile
          label="um/uh per min"
          value={formatOneDecimal(m?.um_uh_per_min)}
          unit="/min"
          detail={m ? `${m.um_uh_count} total` : undefined}
          loading={metricsLoading}
        />
        <MetricTile
          label="Candidate fillers per min (raw)"
          value={formatOneDecimal(m?.candidate_fillers_per_min)}
          unit="/min"
          detail={m ? `${m.candidate_total} raw` : undefined}
          loading={metricsLoading}
        />
        <MetricTile
          label="Repeats + false starts per min"
          value={formatOneDecimal(m?.repeats_false_starts_per_min)}
          unit="/min"
          detail={
            m ? `${m.repeat_count} repeats, ${m.false_start_count} false starts` : undefined
          }
          loading={metricsLoading}
        />
        <MetricTile
          label="Long pauses"
          value={m ? String(m.long_pause_count) : "n/a"}
          detail={
            m?.longest_pause_s !== null && m?.longest_pause_s !== undefined
              ? `Longest ${m.longest_pause_s.toFixed(1)} s at ${formatDurationSeconds(m.longest_pause_at_s)} · ${m.pauses_over_3s} over 3 s`
              : "None over 2.0 s"
          }
          loading={metricsLoading}
        />
        <MetricTile
          label="Speaking time"
          value={formatDurationSeconds(m?.speaking_duration_s)}
          detail={
            m
              ? session?.targetSeconds === 0
                ? "No time limit"
                : m.overtime_s > 0
                  ? `+${formatDurationSeconds(m.overtime_s)} overtime`
                  : `${formatDurationSeconds(m.undertime_s)} under target`
              : undefined
          }
          loading={metricsLoading}
        />
        <MetricTile
          label="Sections"
          value={formatDurationSeconds(m?.body_duration_s)}
          unit="body"
          detail={
            m
              ? `Intro ${formatDurationSeconds(m.intro_duration_s)} / Close ${formatDurationSeconds(m.conclusion_duration_s)}`
              : undefined
          }
          loading={metricsLoading}
        />
      </div>

      {!isLegacy && (
        <div className="flex flex-col gap-3">
          <h2 className="m-0 text-[20px] font-semibold text-text">Computed scores</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <MetricTile
              label="Pace band"
              value={
                computed?.bands.pace !== null && computed?.bands.pace !== undefined
                  ? String(computed.bands.pace)
                  : "n/a"
              }
              unit={computed?.bands.pace !== null && computed ? "/4" : undefined}
              loading={metricsLoading}
            />
            <MetricTile
              label="um/uh band"
              value={
                computed?.bands.um_uh !== null && computed?.bands.um_uh !== undefined
                  ? String(computed.bands.um_uh)
                  : "n/a"
              }
              unit={computed?.bands.um_uh !== null && computed ? "/4" : undefined}
              loading={metricsLoading}
            />
            <MetricTile
              label="Repeats band"
              value={
                computed?.bands.repeats_false_starts !== null &&
                computed?.bands.repeats_false_starts !== undefined
                  ? String(computed.bands.repeats_false_starts)
                  : "n/a"
              }
              unit={
                computed?.bands.repeats_false_starts !== null && computed ? "/4" : undefined
              }
              loading={metricsLoading}
            />
            <MetricTile
              label="Pauses band"
              value={
                computed?.bands.long_pauses !== null &&
                computed?.bands.long_pauses !== undefined
                  ? String(computed.bands.long_pauses)
                  : "n/a"
              }
              unit={computed?.bands.long_pauses !== null && computed ? "/4" : undefined}
              loading={metricsLoading}
            />
            <MetricTile
              label="Timekeeper"
              value={computed ? String(computed.timekeeper.total) : "n/a"}
              unit={computed ? "/5" : undefined}
              detail={
                computed
                  ? `Duration ${computed.timekeeper.duration}/3, intro ${computed.timekeeper.intro}/1, close ${computed.timekeeper.conclusion}/1`
                  : undefined
              }
              loading={metricsLoading}
            />
          </div>
        </div>
      )}

      {!isLegacy && (
        <div className="flex flex-col gap-3">
          <h2 className="m-0 text-[20px] font-semibold text-text">Manual pillars</h2>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
            <MetricTile
              label="👸 Queen — Delivery"
              value={manualPct ? `${manualPct.queen.toFixed(1)}%` : "n/a"}
              detail={manualPct ? `${manualPct.queenRaw}/${manualPct.queenMax} raw` : undefined}
            />
            <MetricTile
              label="🤴 Prince — Body language"
              value={manualPct ? `${manualPct.prince.toFixed(1)}%` : "n/a"}
              detail={manualPct ? `${manualPct.princeRaw}/${manualPct.princeMax} raw` : undefined}
            />
            <MetricTile
              label="👧 Princess — Audience"
              value={manualPct ? `${manualPct.princess.toFixed(1)}%` : "n/a"}
              detail={
                manualPct ? `${manualPct.princessRaw}/${manualPct.princessMax} raw` : undefined
              }
            />
            <Panel compact className="flex flex-col justify-between gap-2">
              <div className="text-[12px] font-medium text-text-muted">Pass scores</div>
              <div className="tabular-nums flex flex-col gap-1 text-[13px] text-text">
                <div className="flex justify-between">
                  <span className="text-text-muted">🎧 Audio</span>
                  <span>{audioPass ? `${audioPass.selfScore}/100` : "n/a"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">🎥 Video</span>
                  <span>{videoPass ? `${videoPass.selfScore}/100` : "n/a"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-text-muted">🎬 Both</span>
                  <span>{bothPass ? `${bothPass.selfScore}/100` : "n/a"}</span>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-5">
        <Stage className="aspect-video w-full">
          {mediaSrc ? (
            <video
              ref={videoRef}
              src={mediaSrc}
              controls
              playsInline
              onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              className="block h-full w-full object-contain"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[14px] text-text-muted">
              Mock recording preview
            </div>
          )}
        </Stage>

        <Panel className="flex max-h-[460px] flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <h2 className="m-0 text-[16px] font-semibold text-text">Transcript</h2>
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-text-muted">
              <span className="rounded-[3px] bg-hl-sound px-1.5 text-text">um/uh</span>
              <span className="underline decoration-hl-candidate decoration-dotted decoration-2 underline-offset-4 text-text">
                Candidate
              </span>
              <span className="rounded-[3px] px-1 outline outline-1 outline-hl-repeat text-text">
                Repeat
              </span>
              <span className="rounded-control bg-hl-pause-bg px-1.5 text-text-muted">
                Pause &gt;2 s
              </span>
            </div>
          </div>

          <div ref={transcriptContainerRef} className="flex-1 overflow-y-auto pr-1">
            {metricsLoading ? (
              <div className="flex flex-col gap-2.5 py-2">
                <div className="h-4 w-full rounded-control bg-surface-2" />
                <div className="h-4 w-5/6 rounded-control bg-surface-2" />
                <div className="h-4 w-4/5 rounded-control bg-surface-2" />
              </div>
            ) : lines.length === 0 ? (
              <p className="m-0 text-[14px] text-text-muted">No transcript available yet.</p>
            ) : (
              lines.map((line, idx) => (
                <TranscriptLine
                  key={`${line.start}-${idx}`}
                  startSeconds={line.start}
                  words={line.words}
                  activeTimeSeconds={currentTime}
                  onSeek={handleSeek}
                />
              ))
            )}
          </div>
        </Panel>
      </div>

      <Panel
        compact
        className="sticky bottom-3 flex flex-col gap-2.5 border-border-strong bg-surface-1 p-3"
      >
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(240px,340px)_auto] lg:items-start">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="next-focus-input"
              className="text-[12px] font-medium text-text-muted"
            >
              Tomorrow&apos;s focus
            </label>
            <input
              id="next-focus-input"
              type="text"
              value={nextFocus}
              onChange={(event) => setNextFocus(event.target.value)}
              placeholder="Paste the focus from your evaluator"
              className="h-10 w-full rounded-control border border-border bg-bg px-3 text-[14px] text-text placeholder:text-text-faint"
            />
          </div>
          <ItemMultiSelect
            items={allItems}
            selected={nextFocusItemIds}
            onChange={setNextFocusItemIds}
            max={3}
          />
          <div className="lg:pt-5">
            <Button
              variant="secondary"
              loading={savingFocus}
              onClick={() => void handleSaveFocus()}
            >
              Save focus
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              loading={exportingPack}
              disabled={isLegacy}
              onClick={() => void handleSavePack()}
            >
              Save evaluator pack…
            </Button>
            <Button
              variant="secondary"
              disabled={isLegacy}
              onClick={() => void handleCopyReport()}
            >
              Copy report
            </Button>
            <Button
              variant="secondary"
              disabled={isLegacy}
              onClick={() => void handleSaveReportAs()}
            >
              Save .md…
            </Button>
            <Button
              variant="secondary"
              onClick={() => void api.openSessionFolder(session.id)}
            >
              Open folder
            </Button>
          </div>

          <Button
            variant="ghost"
            onClick={() =>
              navigate("/practice", {
                state: {
                  presetTopic: {
                    id: session.topicId,
                    text: session.topic,
                    category: session.topicCategory,
                    source: "repeat",
                    repeatOfSessionId: session.id,
                    repeatOfSessionNumber: session.sessionNumber,
                  },
                },
              })
            }
          >
            Practice again with this topic
          </Button>
        </div>

        {isLegacy && (
          <div className="text-[12px] text-text-muted">
            Made with the old checklist. Not compatible with Marking Scheme v1.
          </div>
        )}
      </Panel>
    </div>
  );
}
