import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api, type SessionDetail, type SessionResults } from "@/api";
import { useAppContext } from "@/components/AppContext";
import {
  Button,
  EmptyState,
  MetricTile,
  Panel,
  Stage,
  StatusChip,
  TranscriptLine,
} from "@/components/ui";
import { formatDurationSeconds, formatOneDecimal } from "@/lib/format";
import { groupWordsIntoLines } from "@/lib/transcript-decorate";

export function SummaryScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useAppContext();

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [results, setResults] = useState<SessionResults | null>(null);
  const [locked, setLocked] = useState(false);
  const [nextFocus, setNextFocus] = useState("");
  const [savingFocus, setSavingFocus] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);

  const loadData = useCallback(async () => {
    if (!id) return;
    const detail = await api.getSession(id);
    setSession(detail);
    setNextFocus(detail.nextFocus ?? "");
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

  const m = results?.metrics;
  const metricsLoading = !m && session.job?.state !== "error";
  const mediaSrc = session.recordingAbsPath ? api.resolveMediaUrl(session.recordingAbsPath) : "";

  const handleSaveFocus = async () => {
    setSavingFocus(true);
    try {
      const updated = await api.setNextFocus(
        session.id,
        nextFocus,
        session.nextFocusItemIds ?? [],
      );
      setSession(updated);
      showToast("Focus saved");
    } finally {
      setSavingFocus(false);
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
    <div className="flex flex-col gap-6 pb-20">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="tabular-nums text-[12px] font-medium text-text-muted">
            Session #{session.sessionNumber} — {session.localDate}
          </div>
          <h1 className="m-0 text-[28px] font-semibold leading-tight text-text">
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
          <div className="tabular-nums rounded-panel border border-border bg-surface-1 px-4 py-2 text-[20px] font-semibold text-text">
            {session.overallSelfScore !== null ? `${session.overallSelfScore}/100` : "n/a"}
          </div>
        </div>
      </div>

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

      <div className="grid grid-cols-4 gap-3">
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
          label="Candidate fillers per min"
          value={formatOneDecimal(m?.candidate_fillers_per_min)}
          unit="/min"
          loading={metricsLoading}
        />
        <MetricTile
          label="Repeats"
          value={m ? String(m.repeat_count) : "n/a"}
          loading={metricsLoading}
        />
        <MetricTile
          label="False starts"
          value={m ? String(m.false_start_count) : "n/a"}
          loading={metricsLoading}
        />
        <MetricTile
          label="Long pauses"
          value={m ? String(m.long_pause_count) : "n/a"}
          detail={
            m?.longest_pause_s !== null && m?.longest_pause_s !== undefined
              ? `Longest ${m.longest_pause_s.toFixed(1)} s at ${formatDurationSeconds(m.longest_pause_at_s)}`
              : "None over 2.0 s"
          }
          loading={metricsLoading}
        />
        <MetricTile
          label="Speaking time"
          value={formatDurationSeconds(m?.speaking_duration_s)}
          detail={
            m
              ? m.overtime_s > 0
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

          <div
            ref={transcriptContainerRef}
            className="flex-1 overflow-y-auto pr-1"
          >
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
        className="sticky bottom-4 flex flex-wrap items-center justify-between gap-3 bg-surface-1"
      >
        <div className="flex min-w-[280px] flex-1 items-center gap-2">
          <input
            type="text"
            aria-label="Tomorrow's focus"
            value={nextFocus}
            onChange={(event) => setNextFocus(event.target.value)}
            placeholder="Paste the focus Claude gave you"
            className="h-10 flex-1 rounded-control border border-border bg-bg px-3 text-[14px] text-text placeholder:text-text-faint"
          />
          <Button
            variant="secondary"
            loading={savingFocus}
            onClick={() => void handleSaveFocus()}
          >
            Save focus
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => void handleCopyReport()}>
            Copy report
          </Button>
          <Button variant="secondary" onClick={() => void handleSaveReportAs()}>
            Save .md…
          </Button>
          <Button
            variant="secondary"
            onClick={() => void api.openSessionFolder(session.id)}
          >
            Open folder
          </Button>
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
      </Panel>
    </div>
  );
}
