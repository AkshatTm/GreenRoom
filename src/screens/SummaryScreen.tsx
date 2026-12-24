import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
  Copy,
  Download,
  FolderOpen,
  Mic,
  PersonStanding,
  RotateCcw,
  TriangleAlert,
  Users,
} from "lucide-react";
import { api, isWeb, type SessionDetail, type SessionResults } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { DeleteSessionButton } from "@/components/session/DeleteSessionButton";
import { JobNotice } from "@/components/review/JobNotice";
import {
  Button,
  EmptyState,
  ItemMultiSelect,
  Stage,
  TranscriptLine,
} from "@/components/ui";
import { allChecklistItems, type PillarId } from "@/lib/config";
import { resolveStreamedDuration } from "@/lib/media";
import { manualPillarPct, mergeRatings } from "@/lib/scoring";
import { errorMessage, formatDurationSeconds, formatOneDecimal } from "@/lib/format";
import { groupWordsIntoLines } from "@/lib/transcript-decorate";

type StatProps = {
  label: string;
  value: string;
  unit?: string;
  detail?: string;
  loading?: boolean;
  large?: boolean;
};

function Stat({ label, value, unit, detail, loading = false, large = false }: StatProps) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-[13px] text-text-muted">{label}</dt>
      {loading ? (
        <dd className="m-0 mt-2 h-7 w-20 rounded-control bg-surface-2">
          <span className="sr-only">Loading</span>
        </dd>
      ) : (
        <>
          <dd
            className={`tabular-nums m-0 mt-1 font-semibold tracking-[-0.02em] text-text ${large ? "text-[52px] leading-none" : "text-[24px]"}`}
          >
            {value}
            {unit && (
              <span className="ml-1.5 text-[14px] font-normal tracking-normal text-text-muted">
                {unit}
              </span>
            )}
          </dd>
          {detail && (
            <dd className="tabular-nums m-0 mt-1 text-[12px] text-text-muted">{detail}</dd>
          )}
        </>
      )}
    </div>
  );
}

function Warning({ children }: { children: string }) {
  return (
    <div className="flex items-start gap-2.5 text-[14px] text-amber">
      <TriangleAlert aria-hidden="true" size={18} strokeWidth={1.8} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

const statGrid = "m-0 grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-4";

export function SummaryScreen() {
  const { id } = useParams<{ id: string }>();
  return <SummarySession key={id} id={id} />;
}

function SummarySession({ id }: { id: string | undefined }) {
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

  const [loadFailed, setLoadFailed] = useState(false);
  const [resultsSettled, setResultsSettled] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const loadData = useCallback(async (): Promise<SessionDetail | null> => {
    if (!id) return null;
    let detail: SessionDetail;
    try {
      detail = await api.getSession(id);
    } catch {
      setLoadFailed(true);
      return null;
    }
    setSession(detail);
    if (!detail.transcriptRevealedAt) {
      setLocked(true);
      setResults(null);
      return detail;
    }
    setLocked(false);
    try {
      setResults(await api.getResults(id));
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "locked") {
        setLocked(true);
      }
      setResults(null);
    }
    setResultsSettled(true);
    return detail;
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData().then((detail) => {
        if (!detail) return;
        setNextFocus(detail.nextFocus ?? "");
        setNextFocusItemIds(detail.nextFocusItemIds ?? []);
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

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
        if (event.state === "done") {
          void loadData();
        }
      });
      if (cancelled) stop();
      else unlisten = stop;
    }
    void subscribe();
    return () => {
      cancelled = true;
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

  if (loadFailed) {
    return (
      <EmptyState
        message="This session could not be opened."
        action={<Button onClick={() => navigate("/history")}>Go to history</Button>}
      />
    );
  }

  if (!session || (!locked && session.transcriptRevealedAt && !resultsSettled)) {
    return (
      <div role="status" aria-label="Loading summary" className="flex flex-col gap-10">
        <div className="h-9 w-2/3 rounded-control bg-surface-1" />
        <div className="h-24 rounded-panel bg-surface-1" />
        <div className="h-48 rounded-panel bg-surface-1" />
      </div>
    );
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
  const jobState = session.job?.state;
  const metricsLoading =
    !m && jobState !== undefined && jobState !== "done" && jobState !== "error";
  const mediaSrc = session.recordingAbsPath ? api.resolveMediaUrl(session.recordingAbsPath) : "";

  const audioPass = session.reviews.find((r) => r.pass === "audio");
  const videoPass = session.reviews.find((r) => r.pass === "video");
  const bothPass = session.reviews.find((r) => r.pass === "both");

  const ratings = mergeRatings(session.reviews.map((r) => r.ratings));
  const missingItems = isLegacy ? [] : allItems.filter((item) => ratings[item.id] === 0);

  const band = (value: number | null | undefined) =>
    value === null || value === undefined
      ? { value: "n/a" }
      : { value: String(value), unit: "/4" };

  const pillarPct = (key: PillarId) => {
    const pct = manualPct?.[key] ?? manualPillarPct(ratings, rubric.checklists, key);
    return pct === null ? "n/a" : `${pct.toFixed(1)}%`;
  };

  const pillars = [
    { name: "Queen", area: "Delivery", Icon: Mic, key: "queen" },
    { name: "Prince", area: "Body language", Icon: PersonStanding, key: "prince" },
    { name: "Princess", area: "Audience", Icon: Users, key: "princess" },
  ] as const;

  const retry = async () => {
    try {
      await api.retryProcessing(session.id);
      await loadData();
    } catch {
      showToast("Could not retry. Try again.");
    }
  };

  const handleSaveFocus = async () => {
    setSavingFocus(true);
    try {
      const updated = await api.setNextFocus(session.id, nextFocus, nextFocusItemIds);
      setSession(updated);
      showToast("Focus saved");
    } catch {
      showToast("Could not save the focus. Try again.");
    } finally {
      setSavingFocus(false);
    }
  };

  const handleSavePack = async () => {
    setExportingPack(true);
    try {
      const res = await api.saveEvaluatorPack(session.id);
      if (res) {
        showToast(
          isWeb ? "Report and recording downloaded" : "Evaluator pack saved",
          isWeb
            ? undefined
            : { label: "Open folder", onClick: () => void api.openPackFolder() },
        );
      }
    } catch (error) {
      showToast(errorMessage(error, "Could not save the evaluator pack. Try again."));
    } finally {
      setExportingPack(false);
    }
  };

  const handleCopyReport = async () => {
    try {
      await api.copyReport(session.id);
      showToast("Report copied");
    } catch (error) {
      showToast(errorMessage(error, "Could not copy the report. Try again."));
    }
  };

  const handleSaveReportAs = async () => {
    try {
      const savedPath = await api.saveReportAs(session.id);
      if (savedPath) showToast("Report saved");
    } catch (error) {
      showToast(errorMessage(error, "Could not save the report. Try again."));
    }
  };

  const handleOpenFolder = async () => {
    try {
      await api.openSessionFolder(session.id);
    } catch {
      showToast("Could not open the folder.");
    }
  };

  return (
    <div className="flex flex-col gap-10 pb-4">
      <header className="flex flex-col gap-3">
        <div>
          <div className="tabular-nums flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-text-muted">
            <span>Session #{session.sessionNumber}</span>
            <span>{session.localDate}</span>
            <span>{session.topicCategory}</span>
            {session.topicId && <span className="text-text-faint">{session.topicId}</span>}
            {isLegacy && <span>Legacy</span>}
          </div>
          <h1
            title={session.topic}
            className="m-0 mt-1 line-clamp-6 max-w-[760px] text-[28px] leading-tight font-semibold break-words text-text"
          >
            {session.topic}
          </h1>
        </div>
        <JobNotice job={session.job} onRetry={() => void retry()} />
        {computed?.no_speech_detected && (
          <Warning>No speech detected. Check the mic and the transcript.</Warning>
        )}
        {session.marksInvalid && (
          <Warning>Marks were out of order. Intro and conclusion durations are excluded.</Warning>
        )}
        {results?.cpuFallbackNotice && (
          <Warning>Transcribed on CPU (GPU ran out of memory)</Warning>
        )}
      </header>

      {isLegacy ? (
        <p className="m-0 text-[14px] text-text-muted">
          Made with the old checklist. Not compatible with Marking Scheme v1.
        </p>
      ) : (
        <section aria-label="Verdict">
          <dl className="m-0 grid grid-cols-2 items-start gap-x-6 gap-y-6 md:grid-cols-[1.4fr_repeat(4,1fr)]">
            <div className="col-span-2 md:col-span-1">
              <Stat
                label="Self score"
                value={session.overallSelfScore === null ? "n/a" : String(session.overallSelfScore)}
                unit={session.overallSelfScore === null ? undefined : "of 100"}
                large
              />
            </div>
            {!isWeb && (
              <Stat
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
            )}
            <Stat label="Audio pass" value={audioPass ? `${audioPass.selfScore}/100` : "n/a"} />
            <Stat label="Video pass" value={videoPass ? `${videoPass.selfScore}/100` : "n/a"} />
            <Stat label="Both pass" value={bothPass ? `${bothPass.selfScore}/100` : "n/a"} />
          </dl>
        </section>
      )}

      <section aria-labelledby="next-heading" className="flex flex-col gap-4">
        <h2 id="next-heading" className="m-0 text-[20px] font-semibold text-text">
          What to work on next
        </h2>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
          <form
            className="flex min-w-0 flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSaveFocus();
            }}
          >
            <div className="flex flex-col gap-1.5">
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
                className="h-10 w-full min-w-0 rounded-control border border-border bg-bg px-3 text-[14px] text-text placeholder:text-text-faint"
              />
            </div>
            <ItemMultiSelect
              items={allItems}
              selected={nextFocusItemIds}
              onChange={setNextFocusItemIds}
              max={3}
            />
            <div>
              <Button type="submit" variant="secondary" loading={savingFocus}>
                Save focus
              </Button>
            </div>
          </form>

          {!isLegacy && (
            <div className="min-w-0">
              <h3 className="m-0 text-[14px] font-semibold text-text">Rated Missing</h3>
              {missingItems.length === 0 ? (
                <p className="m-0 mt-2 text-[14px] text-text-muted">
                  No item was rated Missing.
                </p>
              ) : (
                <ul className="m-0 mt-2 flex max-h-[220px] list-none flex-col gap-2 overflow-y-auto p-0 text-[14px]">
                  {missingItems.map((item) => (
                    <li key={item.id} className="flex gap-2.5">
                      <span className="tabular-nums w-7 shrink-0 text-[12px] leading-[21px] text-text-faint">
                        {item.id}
                      </span>
                      <span className="min-w-0 break-words text-text">{item.label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      {!isWeb && (
        <section aria-labelledby="measured-heading" className="flex flex-col gap-4">
          <h2 id="measured-heading" className="m-0 text-[20px] font-semibold text-text">
            Measured delivery
          </h2>
          {!m && !metricsLoading && jobState !== "error" && (
            <p className="m-0 text-[14px] text-text-muted">
              No measurements for this recording.
            </p>
          )}
          <dl className={statGrid}>
            <Stat
              label="Words per minute"
              value={formatOneDecimal(m?.wpm_overall)}
              unit="WPM"
              loading={metricsLoading}
            />
            <Stat
              label="um/uh per min"
              value={formatOneDecimal(m?.um_uh_per_min)}
              unit="/min"
              detail={m ? `${m.um_uh_count} total` : undefined}
              loading={metricsLoading}
            />
            <Stat
              label="Candidate fillers per min (raw)"
              value={formatOneDecimal(m?.candidate_fillers_per_min)}
              unit="/min"
              detail={m ? `${m.candidate_total} raw` : undefined}
              loading={metricsLoading}
            />
            <Stat
              label="Repeats + false starts per min"
              value={formatOneDecimal(m?.repeats_false_starts_per_min)}
              unit="/min"
              detail={
                m ? `${m.repeat_count} repeats, ${m.false_start_count} false starts` : undefined
              }
              loading={metricsLoading}
            />
            <Stat
              label="Long pauses"
              value={m ? String(m.long_pause_count) : "n/a"}
              detail={
                !m
                  ? undefined
                  : m.longest_pause_s !== null
                    ? `Longest ${m.longest_pause_s.toFixed(1)} s at ${formatDurationSeconds(m.longest_pause_at_s)}, ${m.pauses_over_3s} over 3 s`
                    : "None over 2.0 s"
              }
              loading={metricsLoading}
            />
            <Stat
              label="Speaking time"
              value={formatDurationSeconds(m?.speaking_duration_s)}
              detail={
                m
                  ? session.targetSeconds === 0
                    ? "No time limit"
                    : m.overtime_s > 0
                      ? `+${formatDurationSeconds(m.overtime_s)} overtime`
                      : `${formatDurationSeconds(m.undertime_s)} under target`
                  : undefined
              }
              loading={metricsLoading}
            />
            <Stat
              label="Sections"
              value={formatDurationSeconds(m?.body_duration_s)}
              unit="body"
              detail={
                m
                  ? `Intro ${formatDurationSeconds(m.intro_duration_s)}, close ${formatDurationSeconds(m.conclusion_duration_s)}`
                  : undefined
              }
              loading={metricsLoading}
            />
          </dl>
        </section>
      )}

      {!isLegacy && (
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-8">
          {!isWeb && (
            <section aria-labelledby="bands-heading" className="flex flex-col gap-4">
              <h2 id="bands-heading" className="m-0 text-[20px] font-semibold text-text">
                Computed scores
              </h2>
              <dl className="m-0 grid grid-cols-2 gap-6 sm:grid-cols-4">
                <Stat label="Pace band" {...band(computed?.bands.pace)} loading={metricsLoading} />
                <Stat label="um/uh band" {...band(computed?.bands.um_uh)} loading={metricsLoading} />
                <Stat
                  label="Repeats band"
                  {...band(computed?.bands.repeats_false_starts)}
                  loading={metricsLoading}
                />
                <Stat
                  label="Pauses band"
                  {...band(computed?.bands.long_pauses)}
                  loading={metricsLoading}
                />
              </dl>
            </section>
          )}

          <section aria-labelledby="pillars-heading" className="flex flex-col gap-4">
            <h2 id="pillars-heading" className="m-0 text-[20px] font-semibold text-text">
              Manual pillars
            </h2>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {pillars.map(({ name, area, Icon, key }) => (
                <li key={key} className="flex items-center gap-3 text-[14px]">
                  <Icon aria-hidden="true" size={18} strokeWidth={1.8} className="shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-text">{name}</span>{" "}
                    <span className="text-text-muted">{area}</span>
                  </span>
                  {manualPct && (
                    <span className="tabular-nums text-[12px] text-text-muted">
                      {manualPct[`${key}Raw`]}/{manualPct[`${key}Max`]} raw
                    </span>
                  )}
                  <span className="tabular-nums w-16 text-right text-[16px] font-semibold text-text">
                    {pillarPct(key)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-6">
        <Stage className="aspect-video w-full">
          {mediaSrc ? (
            <video
              ref={videoRef}
              src={mediaSrc}
              controls
              playsInline
              onLoadedMetadata={(event) => resolveStreamedDuration(event.currentTarget)}
              onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              className="block h-full w-full object-contain"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center p-4 text-center text-[14px] text-text-muted">
              {session.recordingAbsPath
                ? "No video preview for this recording"
                : "The recording is on the device that made it. The review is here."}
            </div>
          )}
        </Stage>

        <section aria-labelledby="transcript-heading" className="flex min-w-0 flex-col gap-3">
          <h2 id="transcript-heading" className="m-0 text-[20px] font-semibold text-text">
            Transcript
          </h2>
          {isWeb ? (
            <p className="m-0 max-w-[44ch] text-[14px] leading-[1.6] text-text-muted">
              Transcripts, pace and filler counts need the Windows app, which runs speech recognition
              on your computer.{" "}
              <a
                href="https://github.com/AkshatTm/GreenRoom/releases/latest"
                className="text-text underline underline-offset-4"
              >
                Download it from GitHub
              </a>
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 border-b border-border pb-3 text-[12px] text-text-muted">
                <span className="rounded-[3px] bg-hl-sound px-1.5 text-text">um/uh</span>
                <span className="text-text underline decoration-hl-candidate decoration-dotted decoration-2 underline-offset-4">
                  Candidate
                </span>
                <span className="rounded-[3px] px-1 text-text outline outline-1 outline-hl-repeat">
                  Repeat
                </span>
                <span className="rounded-control bg-hl-pause-bg px-1.5 text-text-muted">
                  Pause &gt;2 s
                </span>
              </div>

              <div className="max-h-[360px] overflow-y-auto p-1">
                {metricsLoading ? (
                  <div role="status" aria-label="Transcript not ready yet" className="flex flex-col gap-2.5 py-2">
                    <div className="h-4 w-full rounded-control bg-surface-2" />
                    <div className="h-4 w-5/6 rounded-control bg-surface-2" />
                    <div className="h-4 w-4/5 rounded-control bg-surface-2" />
                  </div>
                ) : lines.length === 0 ? (
                  <p className="m-0 text-[14px] text-text-muted">
                    No transcript for this recording. Transcription is switched on or off in Settings.
                  </p>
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
            </>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            loading={exportingPack}
            disabled={isLegacy}
            onClick={() => void handleSavePack()}
          >
            Save evaluator pack…
          </Button>
          <Button disabled={isLegacy} onClick={() => void handleCopyReport()}>
            <span className="inline-flex items-center gap-2">
              <Copy aria-hidden="true" size={16} strokeWidth={1.8} />
              Copy report
            </span>
          </Button>
          <Button disabled={isLegacy} onClick={() => void handleSaveReportAs()}>
            <span className="inline-flex items-center gap-2">
              <Download aria-hidden="true" size={16} strokeWidth={1.8} />
              Save .md…
            </span>
          </Button>
          {!isWeb && (
            <Button variant="ghost" onClick={() => void handleOpenFolder()}>
              <span className="inline-flex items-center gap-2">
                <FolderOpen aria-hidden="true" size={16} strokeWidth={1.8} />
                Open folder
              </span>
            </Button>
          )}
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
          <span className="inline-flex items-center gap-2 whitespace-normal">
            <RotateCcw aria-hidden="true" size={16} strokeWidth={1.8} />
            Practice again with this topic
          </span>
        </Button>
        <DeleteSessionButton session={session} onDeleted={() => navigate("/", { replace: true })} />
      </div>
    </div>
  );
}
