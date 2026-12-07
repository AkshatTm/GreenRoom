import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  api,
  type AppInfo,
  type AppSettings,
  type DevicesResponse,
  type SavingStageEvent,
} from "@/api";
import { useAppContext } from "@/components/AppContext";
import { CameraCanvas } from "@/components/session/CameraCanvas";
import {
  Button,
  Kbd,
  LevelMeter,
  Panel,
  Stage,
  TimeBar,
  TimerDisplay,
} from "@/components/ui";
import { thresholds, topicCategoryOrder } from "@/lib/config";
import {
  applyMark,
  emptyMarks,
  markKindForKey,
  type Marks,
} from "@/lib/marks";
import { capState, countdownState, formatClock } from "@/lib/timer";
import { allTopics, buildCustomTopic, type Topic } from "@/lib/topics";

type PracticePhase =
  | "device"
  | "topic"
  | "research"
  | "countin"
  | "speak"
  | "saving";

type PracticeLocationState = {
  presetTopic?: Topic;
} | null;

const savingSteps: Array<{ key: SavingStageEvent["stage"]; label: string }> = [
  { key: "finalising", label: "Finalising video" },
  { key: "extracting_audio", label: "Extracting audio" },
  { key: "building_waveform", label: "Building waveform" },
];

export function PracticeScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setFocusMode, showToast } = useAppContext();

  const presetTopic = (location.state as PracticeLocationState)?.presetTopic ?? null;

  const [phase, setPhase] = useState<PracticePhase>("device");
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [devices, setDevices] = useState<DevicesResponse | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const [frame, setFrame] = useState<Uint8Array | null>(null);
  const [hasReceivedFrame, setHasReceivedFrame] = useState(false);
  const [micDbfs, setMicDbfs] = useState(-60);
  const [micPassed, setMicPassed] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [topic, setTopic] = useState<Topic>(() => {
    if (presetTopic) return presetTopic;
    const first = allTopics()[0];
    return {
      id: first.id,
      text: first.text,
      category: first.category,
      source: "bank",
    };
  });
  const [customMode, setCustomMode] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const [customCategory, setCustomCategory] = useState<string>(topicCategoryOrder[0]);

  const [researchNotes, setResearchNotes] = useState("");
  const [researchElapsed, setResearchElapsed] = useState(0);
  const [researchPreviewReady, setResearchPreviewReady] = useState(false);

  const [countInLeft, setCountInLeft] = useState(thresholds.count_in_seconds);

  const [recordingLive, setRecordingLive] = useState(false);
  const [speakElapsed, setSpeakElapsed] = useState(0);
  const [marks, setMarks] = useState<Marks>(emptyMarks);
  const [capWarningVisible, setCapWarningVisible] = useState(false);
  const [disconnectBanner, setDisconnectBanner] = useState<string | null>(null);

  const [savingStage, setSavingStage] = useState<SavingStageEvent["stage"]>("finalising");
  const stoppingRef = useRef(false);
  const speakStartTimeRef = useRef<number | null>(null);
  const topicRef = useRef(topic);
  const notesRef = useRef(researchNotes);

  useEffect(() => {
    topicRef.current = topic;
  }, [topic]);

  useEffect(() => {
    notesRef.current = researchNotes;
  }, [researchNotes]);

  useEffect(() => {
    setFocusMode(phase === "countin" || phase === "speak");
    return () => setFocusMode(false);
  }, [phase, setFocusMode]);

  const stopPreviewAndMic = useCallback(async () => {
    await Promise.allSettled([api.stopPreview(), api.stopMicMeter()]);
  }, []);

  const startDeviceStreams = useCallback(async () => {
    setDeviceError(null);
    setHasReceivedFrame(false);
    setMicPassed(false);
    setFrame(null);
    try {
      const [appInfo, devList, currentSettings] = await Promise.all([
        api.appInfo(),
        api.listDevices(),
        api.getSettings(),
      ]);
      setInfo(appInfo);
      setDevices(devList);
      setSettings(currentSettings);

      if (devList.cameras.length > 0) {
        await api.startPreview((bytes) => {
          setFrame(bytes);
          setHasReceivedFrame(true);
        });
      }
      if (devList.mics.length > 0) {
        await api.startMicMeter((sample) => {
          setMicDbfs(sample.dbfs);
          if (sample.dbfs > -40) {
            setMicPassed(true);
          }
        });
      }
    } catch (err) {
      const msg =
        err && typeof err === "object" && "message" in err
          ? String((err as { message: string }).message)
          : "Could not open camera or microphone.";
      setDeviceError(msg);
    }
  }, []);

  useEffect(() => {
    if (phase !== "device") return;
    const id = window.setTimeout(() => {
      void startDeviceStreams();
    }, 0);
    return () => window.clearTimeout(id);
  }, [phase, startDeviceStreams]);

  useEffect(() => {
    return () => {
      void stopPreviewAndMic();
    };
  }, [stopPreviewAndMic]);

  const rerollTopic = useCallback(() => {
    void api
      .drawTopic(selectedCategory === "all" ? null : selectedCategory, true)
      .then((st) => {
        if (st.offered) {
          setTopic({
            id: st.offered.topic.id,
            text: st.offered.topic.text,
            category: st.offered.topic.category,
            source: "bank",
          });
        }
      })
      .catch(() => undefined);
  }, [selectedCategory]);

  useEffect(() => {
    if (phase !== "topic") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");
      if (inInput) return;
      if (event.key.toLowerCase() === "r") {
        event.preventDefault();
        rerollTopic();
      } else if (event.key.toLowerCase() === "w") {
        event.preventDefault();
        setCustomMode(true);
      } else if (event.key === "Enter") {
        event.preventDefault();
        setResearchElapsed(0);
        setResearchPreviewReady(false);
        setPhase("research");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, rerollTopic]);

  useEffect(() => {
    if (phase !== "research") return;
    let active = true;
    async function beginResearchPreview() {
      try {
        await api.startPreview((bytes) => {
          if (!active) return;
          setFrame(bytes);
          setResearchPreviewReady(true);
        });
        await api.startMicMeter((sample) => {
          if (active) setMicDbfs(sample.dbfs);
        });
      } catch {
        if (active) setResearchPreviewReady(true);
      }
    }
    void beginResearchPreview();
    return () => {
      active = false;
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "research" || !researchPreviewReady) return;
    const started = Date.now() - researchElapsed * 1000;
    const id = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - started) / 1000);
      setResearchElapsed(elapsed);
      if (elapsed >= thresholds.research_seconds) {
        window.clearInterval(id);
        setCountInLeft(thresholds.count_in_seconds);
        setPhase("countin");
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [phase, researchPreviewReady, researchElapsed]);

  useEffect(() => {
    if (phase !== "research") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT")) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        setCountInLeft(thresholds.count_in_seconds);
        setPhase("countin");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase]);

  useEffect(() => {
    if (phase !== "countin") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPhase("research");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const id = window.setInterval(() => {
      setCountInLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setPhase("speak");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.clearInterval(id);
    };
  }, [phase]);

  const finishRecording = useCallback(
    async (disconnectMessage: string | null = null) => {
      if (stoppingRef.current) return;
      stoppingRef.current = true;
      if (disconnectMessage) {
        setDisconnectBanner(disconnectMessage);
        showToast(disconnectMessage);
      }
      setPhase("saving");
      setSavingStage("finalising");
      try {
        const sessionId = await api.stopRecording(
          {
            topic: topicRef.current.text,
            topicCategory: topicRef.current.category,
            researchNotes: notesRef.current,
            researchSeconds: thresholds.research_seconds,
            targetSeconds: thresholds.target_seconds,
          },
          (event) => setSavingStage(event.stage),
        );
        navigate(`/review/${sessionId}`, { replace: true });
      } catch (err) {
        const msg =
          err && typeof err === "object" && "message" in err
            ? String((err as { message: string }).message)
            : "Could not save the recording.";
        showToast(msg);
        stoppingRef.current = false;
        setPhase("device");
      }
    },
    [navigate, showToast],
  );

  useEffect(() => {
    if (phase !== "speak") return;
    let active = true;
    stoppingRef.current = false;
    speakStartTimeRef.current = null;

    let unlistenStart: (() => void) | null = null;
    let unlistenStop: (() => void) | null = null;

    async function beginRecording() {
      await stopPreviewAndMic();
      if (!active) return;
      setRecordingLive(false);
      setSpeakElapsed(0);
      setMarks(emptyMarks);
      setCapWarningVisible(false);
      setDisconnectBanner(null);
      unlistenStart = await api.onRecordingStarted(() => {
        if (!active) return;
        speakStartTimeRef.current = Date.now();
        setRecordingLive(true);
      });
      unlistenStop = await api.onRecordingStopped((event) => {
        if (!active) return;
        if (event.reason === "disconnected") {
          const clock = formatClock(Math.round(event.durationMs / 1000));
          void finishRecording(
            `Recording stopped: camera or mic disconnected. The take was saved up to ${clock}.`,
          );
        } else if (event.reason === "cap") {
          void finishRecording(null);
        }
      });
      try {
        await api.startRecording((bytes) => {
          if (active) setFrame(bytes);
        });
      } catch (err) {
        if (!active) return;
        const msg =
          err && typeof err === "object" && "message" in err
            ? String((err as { message: string }).message)
            : "Could not start recording.";
        showToast(msg);
        setPhase("device");
      }
    }

    void beginRecording();

    return () => {
      active = false;
      if (unlistenStart) unlistenStart();
      if (unlistenStop) unlistenStop();
    };
  }, [phase, stopPreviewAndMic, finishRecording, showToast]);

  useEffect(() => {
    if (phase !== "speak" || !recordingLive) return;
    const id = window.setInterval(() => {
      if (!speakStartTimeRef.current) return;
      const elapsed = Math.floor((Date.now() - speakStartTimeRef.current) / 1000);
      setSpeakElapsed(elapsed);
      const cap = capState(
        elapsed,
        thresholds.max_recording_seconds,
        thresholds.recording_cap_warning_seconds,
      );
      if (cap === "warning" || cap === "capped") setCapWarningVisible(true);
      if (elapsed >= thresholds.max_recording_seconds + 15) {
        window.clearInterval(id);
        void finishRecording(null);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [phase, recordingLive, finishRecording]);

  useEffect(() => {
    if (phase !== "speak") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === " " || event.key === "Escape") {
        event.preventDefault();
        void finishRecording(null);
        return;
      }
      if (!recordingLive) return;
      const kind = markKindForKey(event.key);
      if (kind) {
        event.preventDefault();
        void api.markHotkey(kind).then((markMs) => {
          setMarks((prev) => applyMark(prev, kind, markMs));
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, recordingLive, finishRecording]);

  const handleDeviceChange = async (field: "cameraName" | "micName", value: string) => {
    await stopPreviewAndMic();
    const updated = await api.saveSettings({ [field]: value || null });
    setSettings(updated);
    await startDeviceStreams();
  };

  if (phase === "device") {
    const hasCamera = (devices?.cameras.length ?? 0) > 0;
    const hasMic = (devices?.mics.length ?? 0) > 0;
    const canContinue = hasReceivedFrame && micPassed;
    const isPrivacyBlocked =
      deviceError !== null &&
      (deviceError.toLowerCase().includes("privacy") ||
        deviceError.toLowerCase().includes("access denied") ||
        deviceError.toLowerCase().includes("blocked"));

    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="m-0 text-[28px] font-semibold text-text">Check camera and mic</h1>
          {info?.encoder && info.encoder !== "h264_nvenc" && (
            <span className="text-[12px] text-text-faint">Using CPU encoding</span>
          )}
        </div>

        <div className="grid grid-cols-[minmax(0,720px)_minmax(280px,1fr)] items-start gap-6">
          <Stage className="aspect-video w-full max-w-[720px]">
            {hasReceivedFrame ? (
              <CameraCanvas frame={frame} mirrored />
            ) : (
              <div className="flex h-full w-full items-center justify-center px-6 text-center text-[14px] text-text-muted">
                {hasCamera ? "Starting camera preview…" : "No camera found"}
              </div>
            )}
          </Stage>

          <Panel className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-text-muted">Camera</span>
              <select
                value={settings?.cameraName ?? devices?.cameras[0]?.name ?? ""}
                onChange={(event) => void handleDeviceChange("cameraName", event.target.value)}
                className="h-10 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
              >
                {!hasCamera && <option value="">No camera found</option>}
                {(devices?.cameras ?? []).map((cam) => (
                  <option key={cam.name} value={cam.name}>
                    {cam.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-text-muted">Microphone</span>
              <select
                value={settings?.micName ?? devices?.mics[0]?.name ?? ""}
                onChange={(event) => void handleDeviceChange("micName", event.target.value)}
                className="h-10 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
              >
                {!hasMic && <option value="">No microphone found</option>}
                {(devices?.mics ?? []).map((mic) => (
                  <option key={mic.name} value={mic.name}>
                    {mic.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-1.5 pt-1">
              <LevelMeter dbfs={micDbfs} />
              <p className="m-0 text-[13px] text-text-muted">
                Say something — the bar should move into green.
              </p>
              {devices?.micMeterFallback && (
                <p className="m-0 text-[12px] text-text-faint">Level shown for default mic</p>
              )}
              {devices?.cameraFallbackNotice && (
                <p className="m-0 text-[12px] text-amber">{devices.cameraFallbackNotice}</p>
              )}
              {devices?.micFallbackNotice && (
                <p className="m-0 text-[12px] text-amber">{devices.micFallbackNotice}</p>
              )}
            </div>

            <div className="flex flex-col gap-1.5 border-t border-border pt-3 text-[13px]">
              <div className={hasReceivedFrame ? "text-done" : "text-tally"}>
                {hasReceivedFrame
                  ? "✓ Camera ready"
                  : hasCamera
                    ? "Waiting for camera frames"
                    : "No camera found"}
              </div>
              <div className={micPassed ? "text-done" : "text-text-muted"}>
                {micPassed
                  ? "✓ Microphone ready"
                  : hasMic
                    ? "Speak to check microphone level"
                    : "No microphone found"}
              </div>
            </div>

            {deviceError && (
              <div className="flex flex-col gap-2 rounded-control border border-tally bg-hl-sound p-3 text-[13px] text-text">
                <span>{deviceError}</span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void startDeviceStreams()}
                  >
                    Retry
                  </Button>
                  {isPrivacyBlocked && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void api.openWindowsPrivacySettings("camera")}
                      >
                        Open Windows camera settings
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void api.openWindowsPrivacySettings("microphone")}
                      >
                        Open Windows mic settings
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}

            <div className="pt-2">
              <Button
                variant="primary"
                disabled={!canContinue}
                onClick={() => {
                  void stopPreviewAndMic();
                  setPhase("topic");
                }}
                className="w-full"
              >
                Continue
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  if (phase === "topic") {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="m-0 text-[28px] font-semibold text-text">Choose a topic</h1>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedCategory("all");
              void api.drawTopic(null, false).then((st) => {
                if (st.offered) {
                  setTopic({
                    id: st.offered.topic.id,
                    text: st.offered.topic.text,
                    category: st.offered.topic.category,
                    source: "bank",
                  });
                }
              });
            }}
            className={`h-8 cursor-pointer rounded-pill border px-3 text-[12px] font-medium transition-colors duration-[var(--dur-fast)] ${
              selectedCategory === "all"
                ? "border-cue bg-cue/16 text-text"
                : "border-border bg-surface-1 text-text-muted hover:bg-surface-2 hover:text-text"
            }`}
          >
            All
          </button>
          {topicCategoryOrder.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setSelectedCategory(cat);
                void api.drawTopic(cat, false).then((st) => {
                  if (st.offered) {
                    setTopic({
                      id: st.offered.topic.id,
                      text: st.offered.topic.text,
                      category: st.offered.topic.category,
                      source: "bank",
                    });
                  }
                });
              }}
              className={`h-8 cursor-pointer rounded-pill border px-3 text-[12px] font-medium transition-colors duration-[var(--dur-fast)] ${
                selectedCategory === cat
                  ? "border-cue bg-cue/16 text-text"
                  : "border-border bg-surface-1 text-text-muted hover:bg-surface-2 hover:text-text"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <Panel className="flex flex-col gap-5 py-8">
          <div className="text-[14px] text-text-muted">{topic.category}</div>
          <div className="max-w-[28ch] text-[40px] font-semibold leading-[1.15] text-text">
            {topic.text}
          </div>

          {customMode && (
            <form
              className="flex max-w-[560px] items-center gap-2 pt-2"
              onSubmit={(event) => {
                event.preventDefault();
                const custom = buildCustomTopic(customInput, customCategory);
                if (custom) {
                  setTopic(custom);
                  setCustomMode(false);
                  setCustomInput("");
                }
              }}
            >
              <select
                value={customCategory}
                onChange={(event) => setCustomCategory(event.target.value)}
                aria-label="Custom topic category"
                className="h-10 rounded-control border border-border-strong bg-surface-2 px-3 text-[14px] text-text"
              >
                {topicCategoryOrder.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <input
                autoFocus
                type="text"
                value={customInput}
                onChange={(event) => setCustomInput(event.target.value)}
                placeholder="Type your topic and press Enter"
                className="h-10 flex-1 rounded-control border border-border-strong bg-surface-2 px-3 text-[14px] text-text placeholder:text-text-faint"
              />
              <Button type="submit" variant="primary" size="md">
                Use topic
              </Button>
              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  setCustomMode(false);
                  setCustomInput("");
                }}
              >
                Cancel
              </Button>
            </form>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button
              variant="primary"
              kbd="Enter"
              onClick={() => {
                setResearchElapsed(0);
                setResearchPreviewReady(false);
                setPhase("research");
              }}
            >
              Start research
            </Button>
            <Button variant="secondary" kbd="R" onClick={rerollTopic}>
              New topic
            </Button>
            <Button variant="secondary" kbd="W" onClick={() => setCustomMode(true)}>
              Write my own
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  if (phase === "research") {
    const researchTimer = countdownState(
      researchElapsed,
      thresholds.research_seconds,
      thresholds.amber_warning_seconds,
    );

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-text-muted">Research</span>
            <h1 className="m-0 text-[20px] font-semibold text-text">{topic.text}</h1>
          </div>
          <Button
            variant="primary"
            kbd="S"
            onClick={() => {
              setCountInLeft(thresholds.count_in_seconds);
              setPhase("countin");
            }}
          >
            Start speaking now
          </Button>
        </div>

        <div className="grid grid-cols-[340px_1fr] items-stretch gap-6">
          <div className="flex flex-col gap-4">
            <Panel className="flex flex-col gap-3">
              <TimerDisplay
                label={researchTimer.label}
                phase={researchTimer.phase}
                size="research"
              />
              <TimeBar
                elapsedSeconds={researchElapsed}
                targetSeconds={thresholds.research_seconds}
                phase={researchTimer.phase}
              />
              {!researchPreviewReady && (
                <div className="text-[12px] text-text-faint">
                  Waiting for camera preview before starting timer…
                </div>
              )}
            </Panel>

            <div className="flex flex-col gap-2">
              <Stage className="aspect-video w-[320px]">
                <CameraCanvas frame={frame} mirrored />
              </Stage>
              <LevelMeter dbfs={micDbfs} />
            </div>
          </div>

          <Panel className="flex flex-col">
            <label htmlFor="research-notes" className="text-[12px] font-medium text-text-muted">
              Research notes
            </label>
            <textarea
              id="research-notes"
              value={researchNotes}
              onChange={(event) => setResearchNotes(event.target.value)}
              placeholder="Notes for yourself. Hidden while you speak, saved with the session."
              className="mt-2 min-h-[320px] flex-1 resize-none rounded-control border border-border bg-bg p-3 text-[14px] leading-[1.5] text-text placeholder:text-text-faint"
            />
          </Panel>
        </div>
      </div>
    );
  }

  if (phase === "countin") {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-bg text-center">
        <div
          key={countInLeft}
          className="tabular-nums text-[128px] font-light leading-none tracking-[-0.02em] text-text transition-opacity duration-[var(--dur-base)]"
        >
          {countInLeft}
        </div>
        <div className="text-[16px] text-text-muted">Recording starts…</div>
        <div className="mt-4 flex items-center gap-2 text-[12px] text-text-faint">
          <Kbd>Esc</Kbd>
          <span>Cancel back to research</span>
        </div>
      </div>
    );
  }

  if (phase === "speak") {
    const speakTimer = countdownState(
      speakElapsed,
      thresholds.target_seconds,
      thresholds.amber_warning_seconds,
    );

    return (
      <div className="flex h-full w-full flex-col items-center justify-between gap-4 bg-bg p-6">
        <div className="flex min-h-0 w-full flex-1 items-center justify-center">
          <Stage
            live={recordingLive}
            className="aspect-video max-h-full w-full max-w-[1200px]"
          >
            <CameraCanvas frame={frame} mirrored />

            {!recordingLive && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-[16px] text-text">
                Starting camera…
              </div>
            )}

            {recordingLive && (
              <div className="absolute top-4 left-4 inline-flex items-center gap-2 rounded-pill bg-bg/85 px-3 py-1 text-[12px] font-medium text-text">
                <span className="tally-dot-pulse h-2 w-2 rounded-pill bg-tally" />
                <span>Recording</span>
              </div>
            )}

            <div className="absolute top-4 right-4 max-w-[440px] rounded-control bg-bg/75 px-3 py-1.5 text-right text-[14px] text-text-muted">
              {topic.text}
            </div>

            {capWarningVisible && (
              <div className="absolute top-14 left-1/2 -translate-x-1/2 rounded-control border border-amber bg-surface-3 px-4 py-2 text-[13px] font-medium text-text">
                Recording stops at 10:00.
              </div>
            )}

            {disconnectBanner && (
              <div className="absolute top-24 left-1/2 -translate-x-1/2 rounded-control border border-tally bg-surface-3 px-4 py-2 text-[13px] font-medium text-text">
                {disconnectBanner}
              </div>
            )}

            <div className="stage-scrim absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 px-6 pt-16 pb-6">
              <TimerDisplay
                label={speakTimer.label}
                phase={speakTimer.phase}
                size="speak"
              />

              <div className="flex flex-col items-end gap-2">
                <button
                  type="button"
                  disabled={!recordingLive}
                  onClick={() => {
                    void api.markHotkey("intro").then((markMs) => {
                      setMarks((prev) => applyMark(prev, "intro", markMs));
                    });
                  }}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-control border px-3 py-1.5 text-[13px] font-medium ${
                    marks.introMs !== null
                      ? "border-done bg-done/16 text-done"
                      : "border-border-strong bg-bg/80 text-text"
                  }`}
                >
                  <Kbd>I</Kbd>
                  <span className="tabular-nums">
                    {marks.introMs !== null
                      ? `Intro ended ${formatClock(marks.introMs / 1000)}`
                      : "Intro ended"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!recordingLive}
                  onClick={() => {
                    void api.markHotkey("conclusion").then((markMs) => {
                      setMarks((prev) => applyMark(prev, "conclusion", markMs));
                    });
                  }}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-control border px-3 py-1.5 text-[13px] font-medium ${
                    marks.conclusionMs !== null
                      ? "border-done bg-done/16 text-done"
                      : "border-border-strong bg-bg/80 text-text"
                  }`}
                >
                  <Kbd>C</Kbd>
                  <span className="tabular-nums">
                    {marks.conclusionMs !== null
                      ? `Conclusion started ${formatClock(marks.conclusionMs / 1000)}`
                      : "Conclusion started"}
                  </span>
                </button>
              </div>
            </div>

            <TimeBar
              elapsedSeconds={speakElapsed}
              targetSeconds={thresholds.target_seconds}
              phase={speakTimer.phase}
              isOvertime={speakTimer.isOvertime}
              className="absolute inset-x-0 bottom-0"
            />
          </Stage>
        </div>

        <div className="flex items-center justify-center">
          <Button variant="danger" kbd="Space" onClick={() => void finishRecording(null)}>
            Stop
          </Button>
        </div>
      </div>
    );
  }

  const currentIdx = savingSteps.findIndex((s) => s.key === savingStage);

  return (
    <div className="flex min-h-[540px] items-center justify-center">
      <Panel className="w-full max-w-[440px]">
        <h1 className="m-0 text-[20px] font-semibold text-text">Saving your take</h1>
        <div className="mt-4 flex flex-col gap-3">
          {savingSteps.map((step, idx) => {
            const doneStep = savingStage === "done" || idx < currentIdx;
            const activeStep = savingStage !== "done" && idx === currentIdx;
            return (
              <div key={step.key} className="flex items-center gap-3 text-[14px]">
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-pill text-[12px] ${
                    doneStep
                      ? "bg-done/20 text-done"
                      : activeStep
                        ? "bg-cue/20 text-cue"
                        : "bg-surface-3 text-text-faint"
                  }`}
                >
                  {doneStep ? "✓" : activeStep ? "•" : ""}
                </span>
                <span className={doneStep || activeStep ? "text-text" : "text-text-muted"}>
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
