import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Circle, CircleCheck } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import {
  api,
  isWeb,
  type AppInfo,
  type AppSettings,
  type DevicesResponse,
  type SavingStageEvent,
  type TopicState,
} from "@/api";
import { useAppContext } from "@/components/AppContext";
import { StageDoor } from "@/components/scene/StageDoor";
import { CameraCanvas } from "@/components/session/CameraCanvas";
import {
  Button,
  FilterChip,
  Kbd,
  LevelMeter,
  Panel,
  Stage,
  TechniqueCard,
  TimeBar,
  TimerDisplay,
} from "@/components/ui";
import { TimePicker, type TimePreset } from "@/components/session/TimePicker";
import { errorMessage } from "@/lib/format";
import { allChecklistItems } from "@/lib/config";
import {
  applyMark,
  emptyMarks,
  markKindForKey,
  type Marks,
} from "@/lib/marks";
import { planLineStatus, skipButtonState } from "@/lib/review-helpers";
import {
  capState,
  countdownState,
  effectiveRecordingCapSeconds,
  elapsedTimerState,
  formatClock,
} from "@/lib/timer";
import { buildCustomTopic, type Topic } from "@/lib/topics";

type PracticePhase =
  | "device"
  | "topic"
  | "timing"
  | "research"
  | "countin"
  | "speak"
  | "saving";

function bankTopic(state: TopicState): Topic | null {
  if (!state.offered) return null;
  const { id, text, category } = state.offered.topic;
  return { id, text, category, source: "bank" };
}

type PracticeLocationState = {
  presetTopic?: Topic;
} | null;

const savingSteps: Array<{ key: SavingStageEvent["stage"]; label: string }> = [
  { key: "finalising", label: "Finalising video" },
  { key: "extracting_audio", label: "Extracting audio" },
  { key: "building_waveform", label: "Building waveform" },
];

const notesPlaceholder =
  "Plan: <opening> → <body technique(s)> → <point technique> | Stance: <one line>\nExample: Plan: KWA → SPELT + VAP → PEEP | Stance: Delimitation is needed, but with a cap that protects states that controlled population.";

const RESEARCH_PRESETS: TimePreset[] = [
  { label: "No limit", seconds: null },
  { label: "1 min", seconds: 60 },
  { label: "3 min", seconds: 180 },
  { label: "5 min", seconds: 300 },
  { label: "10 min", seconds: 600 },
];

const SPEAK_PRESETS: TimePreset[] = [
  { label: "2 min", seconds: 120 },
  { label: "3 min", seconds: 180 },
  { label: "5 min", seconds: 300 },
  { label: "7 min", seconds: 420 },
  { label: "10 min", seconds: 600 },
  { label: "No limit", seconds: null },
];

function DeviceStatus({ ready, children }: { ready: boolean; children: ReactNode }) {
  const Icon = ready ? CircleCheck : Circle;
  return (
    <div className={`flex items-center gap-2 ${ready ? "text-done" : "text-text-muted"}`}>
      <Icon aria-hidden="true" size={16} strokeWidth={1.8} />
      <span>{children}</span>
    </div>
  );
}

export function PracticeScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setFocusMode, showToast, rubric, refreshStreak } = useAppContext();
  const thresholds = rubric.thresholds;

  const presetTopic = (location.state as PracticeLocationState)?.presetTopic ?? null;
  const isRepeatPreset = presetTopic?.source === "repeat";

  const [phase, setPhase] = useState<PracticePhase>("device");
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [devices, setDevices] = useState<DevicesResponse | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [framingGuide, setFramingGuide] = useState(true);

  const [frame, setFrame] = useState<Uint8Array | null>(null);
  const [hasReceivedFrame, setHasReceivedFrame] = useState(false);
  const [micDbfs, setMicDbfs] = useState(-60);
  const [micPassed, setMicPassed] = useState(false);

  const [topicState, setTopicState] = useState<TopicState | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [topic, setTopic] = useState<Topic | null>(() => presetTopic);
  const [customMode, setCustomMode] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const [customCategory, setCustomCategory] = useState<string>(
    rubric.categories[0] ?? "Interview",
  );
  const [researchLength, setResearchLength] = useState<number | null>(null);
  const [speakTargetSeconds, setSpeakTargetSeconds] = useState<number | null>(
    thresholds.target_seconds,
  );
  const [returnPhaseAfterDevice, setReturnPhaseAfterDevice] = useState<PracticePhase | null>(null);
  const [techniqueCollapsed, setTechniqueCollapsed] = useState(false);
  const [previousFocus, setPreviousFocus] = useState<{ text: string; itemIds: string[] } | null>(
    null,
  );

  const [researchNotes, setResearchNotes] = useState("");
  const [researchElapsed, setResearchElapsed] = useState(0);
  const [researchPreviewReady, setResearchPreviewReady] = useState(false);

  const [countInLeft, setCountInLeft] = useState(thresholds.count_in_seconds);

  const [recordingLive, setRecordingLive] = useState(false);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [recordingAttempt, setRecordingAttempt] = useState(0);
  const [speakElapsed, setSpeakElapsed] = useState(0);
  const [marks, setMarks] = useState<Marks>(emptyMarks);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [capWarningVisible, setCapWarningVisible] = useState(false);
  const [disconnectBanner, setDisconnectBanner] = useState<string | null>(null);

  const [savingStage, setSavingStage] = useState<SavingStageEvent["stage"]>("finalising");
  const stoppingRef = useRef(false);
  const speakStartTimeRef = useRef<number | null>(null);
  const researchStartTimeRef = useRef<number | null>(null);
  const researchElapsedRef = useRef(0);
  const deviceRunRef = useRef(0);
  const autoAdvancedRef = useRef(false);
  const topicRef = useRef<Topic | null>(topic);
  const notesRef = useRef(researchNotes);
  const researchLengthRef = useRef<number | null>(researchLength);
  const speakTargetRef = useRef<number | null>(speakTargetSeconds);
  const returnPhaseAfterDeviceRef = useRef<PracticePhase | null>(returnPhaseAfterDevice);

  useEffect(() => {
    topicRef.current = topic;
  }, [topic]);

  useEffect(() => {
    notesRef.current = researchNotes;
  }, [researchNotes]);

  useEffect(() => {
    researchLengthRef.current = researchLength;
  }, [researchLength]);

  useEffect(() => {
    speakTargetRef.current = speakTargetSeconds;
  }, [speakTargetSeconds]);

  useEffect(() => {
    returnPhaseAfterDeviceRef.current = returnPhaseAfterDevice;
  }, [returnPhaseAfterDevice]);

  useEffect(() => {
    setFocusMode(phase === "countin" || phase === "speak");
    return () => setFocusMode(false);
  }, [phase, setFocusMode]);

  const stopPreviewAndMic = useCallback(async () => {
    deviceRunRef.current += 1;
    await Promise.allSettled([api.stopPreview(), api.stopMicMeter()]);
  }, []);

  const syncTopicFromState = useCallback(
    (state: TopicState) => {
      setTopicState(state);
      if (!isRepeatPreset && (!returnPhaseAfterDeviceRef.current || !topicRef.current)) {
        if (state.offered) setSelectedCategory(state.offered.categoryFilter ?? "all");
        setTopic(bankTopic(state));
      }
    },
    [isRepeatPreset],
  );

  const enterResearch = useCallback(() => {
    researchStartTimeRef.current = null;
    researchElapsedRef.current = 0;
    autoAdvancedRef.current = false;
    setResearchElapsed(0);
    setResearchPreviewReady(false);
    setPhase("research");
  }, []);

  const enterCountIn = useCallback(() => {
    void stopPreviewAndMic();
    setCountInLeft(thresholds.count_in_seconds);
    setRecordingError(null);
    setPhase("countin");
  }, [stopPreviewAndMic, thresholds.count_in_seconds]);

  const startDeviceStreams = useCallback(async () => {
    deviceRunRef.current += 1;
    const run = deviceRunRef.current;
    const isStale = () => run !== deviceRunRef.current;
    setDeviceError(null);
    setHasReceivedFrame(false);
    setMicPassed(false);
    setFrame(null);
    try {
      const [appInfo, devList, currentSettings, tState, sessionList] = await Promise.all([
        api.appInfo(),
        api.listDevices(),
        api.getSettings(),
        api.getTopicState().catch(() => null),
        api.listSessions().catch(() => []),
      ]);
      if (isStale()) return;
      setInfo(appInfo);
      setDevices(devList);
      setSettings(currentSettings);
      setFramingGuide(currentSettings.framingGuideDefault);
      if (tState) {
        syncTopicFromState(tState);
      }

      const latestWithFocus = sessionList.find(
        (s) => s.nextFocus && s.nextFocus.trim().length > 0,
      );
      if (latestWithFocus) {
        const detail = await api.getSession(latestWithFocus.id).catch(() => null);
        if (detail?.nextFocus) {
          setPreviousFocus({
            text: detail.nextFocus,
            itemIds: detail.nextFocusItemIds ?? [],
          });
        }
      } else {
        setPreviousFocus(null);
      }

      if (isStale()) return;
      if (devList.cameras.length > 0) {
        await api.startPreview((bytes) => {
          setFrame(bytes);
          setHasReceivedFrame(true);
        });
      }
      if (isStale()) return;
      if (devList.mics.length > 0) {
        await api.startMicMeter((sample) => {
          setMicDbfs(sample.dbfs);
          if (sample.dbfs > -40) {
            setMicPassed(true);
          }
        });
      }
    } catch (err) {
      if (isStale()) return;
      const msg = errorMessage(err, "Could not open camera or microphone.");
      setDeviceError(msg);
    }
  }, [syncTopicFromState]);

  useEffect(() => {
    if (phase !== "device") return;
    const id = window.setTimeout(() => {
      void startDeviceStreams();
    }, 0);
    return () => window.clearTimeout(id);
  }, [phase, startDeviceStreams]);

  useEffect(() => {
    if (phase !== "device") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "SELECT" || target.tagName === "INPUT")) return;
      if (event.key.toLowerCase() === "g") {
        event.preventDefault();
        setFramingGuide((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase]);

  useEffect(() => {
    return () => {
      void stopPreviewAndMic();
    };
  }, [stopPreviewAndMic]);

  const handleSelectCategory = useCallback(
    async (category: string) => {
      setSelectedCategory(category);
      try {
        const next = await api.drawTopic(category === "all" ? null : category, false);
        setTopicState(next);
        setTopic(bankTopic(next));
      } catch (err) {
        const msg = errorMessage(err, "Could not draw a topic.");
        showToast(msg);
      }
    },
    [showToast],
  );

  const handleSkipTopic = useCallback(async () => {
    if (isRepeatPreset) return;
    if ((topicState?.offered?.skipsLeft ?? 0) <= 0) return;
    try {
      const next = await api.drawTopic(selectedCategory === "all" ? null : selectedCategory, true);
      setTopicState(next);
      if (next.offered) setTopic(bankTopic(next));
    } catch (err) {
      const msg = errorMessage(err, "No skips left for this session.");
      showToast(msg);
    }
  }, [isRepeatPreset, selectedCategory, showToast, topicState]);

  useEffect(() => {
    if (phase !== "topic") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");
      if (inInput) return;
      if (event.key.toLowerCase() === "r" && !isRepeatPreset) {
        event.preventDefault();
        void handleSkipTopic();
      } else if (event.key.toLowerCase() === "w") {
        event.preventDefault();
        setCustomMode(true);
      } else if (event.key === "Enter" && topic) {
        event.preventDefault();
        setPhase("timing");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, handleSkipTopic, isRepeatPreset, topic]);

  useEffect(() => {
    if (phase !== "timing") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");
      if (inInput) return;
      if (event.key === "Enter") {
        event.preventDefault();
        enterResearch();
      } else if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        enterCountIn();
      } else if (event.key === "Escape") {
        event.preventDefault();
        setPhase("topic");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, enterResearch, enterCountIn]);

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
        if (!active) return;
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
    if (phase !== "research") return;
    if (researchLength !== null && !researchPreviewReady) return;
    const started = Date.now() - researchElapsedRef.current * 1000;
    researchStartTimeRef.current = started;
    const id = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - started) / 1000);
      researchElapsedRef.current = elapsed;
      setResearchElapsed(elapsed);
      const target = researchLengthRef.current;
      if (target !== null && elapsed >= target && !autoAdvancedRef.current) {
        autoAdvancedRef.current = true;
        window.clearInterval(id);
        enterCountIn();
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [phase, researchPreviewReady, researchLength, enterCountIn]);

  useEffect(() => {
    if (phase !== "research") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT")) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        enterCountIn();
      } else if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        setTechniqueCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, enterCountIn]);

  useEffect(() => {
    if (phase !== "countin") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPhase("research");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const endsAt = Date.now() + thresholds.count_in_seconds * 1000;
    const id = window.setInterval(() => {
      const left = Math.ceil((endsAt - Date.now()) / 1000);
      if (left > 0) {
        setCountInLeft(left);
        return;
      }
      window.clearInterval(id);
      setPhase("speak");
    }, 100);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.clearInterval(id);
    };
  }, [phase, thresholds.count_in_seconds]);

  const finishRecording = useCallback(
    async (disconnectMessage: string | null = null) => {
      if (stoppingRef.current) return;
      stoppingRef.current = true;
      if (disconnectMessage) {
        setDisconnectBanner(disconnectMessage);
        showToast(disconnectMessage);
      }
      setSaveError(null);
      setPhase("saving");
      setSavingStage("finalising");
      const activeTopic = topicRef.current;
      try {
        const sessionId = await api.stopRecording(
          {
            topic: activeTopic?.text ?? "Untitled topic",
            topicCategory: activeTopic?.category ?? "Interview",
            topicSource: activeTopic?.source ?? "custom",
            topicId: activeTopic?.id ?? null,
            customCategory: activeTopic?.source === "custom" ? activeTopic.category : null,
            repeatOfSessionId: activeTopic?.repeatOfSessionId ?? null,
            researchNotes: notesRef.current,
            researchSeconds: researchLengthRef.current ?? 0,
            targetSeconds: speakTargetRef.current ?? 0,
          },
          (event) => setSavingStage(event.stage),
        );
        void refreshStreak();
        navigate(`/review/${sessionId}`, { replace: true });
      } catch (err) {
        const msg = errorMessage(err, "Could not save the recording.");
        stoppingRef.current = false;
        setSaveError(msg);
      }
    },
    [navigate, showToast, refreshStreak],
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
      setRecordingError(null);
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
        if (event.reason === "failed") {
          setRecordingLive(false);
          setRecordingError(
            event.error ?? "Camera or microphone failed to start recording.",
          );
        } else if (event.reason === "disconnected") {
          if (event.durationMs > 0) {
            const clock = formatClock(Math.round(event.durationMs / 1000));
            void finishRecording(
              `Recording stopped: camera or mic disconnected. The take was saved up to ${clock}.`,
            );
          } else {
            setRecordingLive(false);
            setRecordingError(
              event.error ?? "Camera or microphone disconnected before recording started.",
            );
          }
        } else if (event.reason === "cap") {
          void finishRecording(null);
        }
      });
      const capSeconds = effectiveRecordingCapSeconds(
        speakTargetRef.current,
        thresholds.max_recording_seconds,
      );
      try {
        await api.startRecording((bytes) => {
          if (active) setFrame(bytes);
        }, capSeconds);
      } catch (err) {
        if (!active) return;
        const msg = errorMessage(err, "Could not start recording.");
        setRecordingLive(false);
        setRecordingError(msg);
        showToast(msg);
      }
    }

    void beginRecording();

    return () => {
      active = false;
      if (unlistenStart) unlistenStart();
      if (unlistenStop) unlistenStop();
    };
  }, [
    phase,
    recordingAttempt,
    stopPreviewAndMic,
    finishRecording,
    showToast,
    thresholds.max_recording_seconds,
  ]);

  useEffect(() => {
    if (!isWeb || (phase !== "speak" && phase !== "saving")) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [phase]);

  useEffect(() => {
    if (phase !== "speak" || !recordingLive) return;
    const capSeconds = effectiveRecordingCapSeconds(
      speakTargetRef.current,
      thresholds.max_recording_seconds,
    );
    const id = window.setInterval(() => {
      if (!speakStartTimeRef.current) return;
      const elapsed = Math.floor((Date.now() - speakStartTimeRef.current) / 1000);
      setSpeakElapsed(elapsed);
      if (capSeconds > 0) {
        const cap = capState(
          elapsed,
          capSeconds,
          thresholds.recording_cap_warning_seconds,
        );
        if (cap === "warning" || cap === "capped") setCapWarningVisible(true);
        if (elapsed >= capSeconds + 15) {
          window.clearInterval(id);
          void finishRecording(null);
        }
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [
    phase,
    recordingLive,
    finishRecording,
    thresholds.max_recording_seconds,
    thresholds.recording_cap_warning_seconds,
  ]);

  useEffect(() => {
    if (phase !== "speak") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (recordingError) {
        if (event.key === "Escape") {
          event.preventDefault();
          setRecordingError(null);
          setPhase("research");
        }
        return;
      }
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
  }, [phase, recordingLive, recordingError, finishRecording]);

  const handleDeviceChange = async (field: "cameraName" | "micName", value: string) => {
    await stopPreviewAndMic();
    const updated = await api.saveSettings({ [field]: value || null });
    setSettings(updated);
    await startDeviceStreams();
  };

  const itemsById = useMemo(
    () => new Map(allChecklistItems(rubric.checklists).map((item) => [item.id, item])),
    [rubric.checklists],
  );

  const planStatus = useMemo(() => planLineStatus(researchNotes), [researchNotes]);

  const categoryTechniqueRow = useMemo(() => {
    const cat = topic?.category;
    if (!cat) return null;
    return rubric.techniques.categories.find((row) => row.category === cat) ?? null;
  }, [rubric.techniques.categories, topic?.category]);

  if (phase === "device") {
    const hasCamera = (devices?.cameras.length ?? 0) > 0;
    const hasMic = (devices?.mics.length ?? 0) > 0;
    const canContinue = hasReceivedFrame && micPassed;
    const isPrivacyBlocked =
      deviceError !== null &&
      (deviceError.toLowerCase().includes("access") ||
        deviceError.toLowerCase().includes("denied") ||
        deviceError.toLowerCase().includes("privacy"));

    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="m-0 text-[28px] font-semibold leading-tight text-text">Device check</h1>
          <div className="flex items-center gap-3">
            {!isWeb && info && info.encoder !== "h264_nvenc" && (
              <span className="text-[12px] text-text-faint">Using CPU encoding</span>
            )}
            <Button
              variant={framingGuide ? "secondary" : "ghost"}
              size="sm"
              kbd="G"
              onClick={() => setFramingGuide((prev) => !prev)}
            >
              {framingGuide ? "Framing guide on" : "Framing guide off"}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Stage className="aspect-video w-full">
            <CameraCanvas frame={frame} mirrored />
            {framingGuide && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                <div className="absolute inset-x-0 top-1/3 h-px bg-border-strong" />
                <div className="absolute inset-y-0 left-1/2 w-px bg-border-strong" />
                <div className="stage-scrim absolute inset-x-0 bottom-0 px-4 pt-8 pb-3 text-[12px] text-text-muted">
                  Head to waist in frame, lens at eye level
                </div>
              </div>
            )}
          </Stage>

          <Panel className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-text-muted">Camera</span>
              <select
                value={settings?.cameraName ?? ""}
                onChange={(event) => void handleDeviceChange("cameraName", event.target.value)}
                className="h-10 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
              >
                <option value="">First available camera</option>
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
                value={settings?.micName ?? ""}
                onChange={(event) => void handleDeviceChange("micName", event.target.value)}
                className="h-10 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
              >
                <option value="">First available microphone</option>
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
                Say something. The bar should move into green.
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
              <DeviceStatus ready={hasReceivedFrame}>
                {hasReceivedFrame
                  ? "Camera ready"
                  : devices === null || hasCamera
                    ? "Waiting for the camera"
                    : "No camera found"}
              </DeviceStatus>
              <DeviceStatus ready={micPassed}>
                {micPassed
                  ? "Microphone ready"
                  : devices === null || hasMic
                    ? "Speak to check microphone level"
                    : "No microphone found"}
              </DeviceStatus>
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
                  {!isWeb && isPrivacyBlocked && (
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
                  const nextPhase = returnPhaseAfterDevice ?? "topic";
                  setReturnPhaseAfterDevice(null);
                  setPhase(nextPhase);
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
    const skipUi = skipButtonState(topicState?.offered?.skipsLeft ?? 0);

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="m-0 text-[28px] font-semibold text-text">Choose a topic</h1>
        </div>

        {!isRepeatPreset && (
          <div className="flex flex-wrap items-center gap-1.5">
            {["all", ...rubric.categories].map((category) => (
              <FilterChip
                key={category}
                selected={selectedCategory === category}
                onClick={() => void handleSelectCategory(category)}
              >
                {category === "all" ? "All" : category}
              </FilterChip>
            ))}
          </div>
        )}

        <section className="flex flex-col gap-5 pt-4">
          {topicState?.filteredPoolEmpty && !topic ? (
            <div className="flex flex-col items-start gap-4">
              <div className="text-[16px] text-text">
                All {selectedCategory} topics are done in this cycle.
              </div>
              <Button variant="primary" onClick={() => void handleSelectCategory("all")}>
                Show all categories
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[14px] text-text-muted">{topic?.category ?? ""}</span>
                {topic?.id && (
                  <span className="tabular-nums text-[12px] text-text-faint">{topic.id}</span>
                )}
                {isRepeatPreset && (
                  <span className="rounded-pill border border-cue/60 bg-cue/16 px-2.5 py-0.5 text-[12px] font-medium text-cue">
                    Repeat of session #{presetTopic?.repeatOfSessionNumber ?? ""}
                  </span>
                )}
              </div>

              <div className="max-w-[24ch] text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-balance text-text md:text-[40px]">
                {topic?.text ?? "Loading topic…"}
              </div>

              {topicState && (
                <div className="tabular-nums text-[12px] text-text-muted">
                  Topic bank: {topicState.done} of {topicState.total} done, cycle {topicState.cycle}
                </div>
              )}

              {customMode && (
                <form
                  className="flex flex-wrap items-center gap-2 pt-2"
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
                  <input
                    autoFocus
                    type="text"
                    value={customInput}
                    onChange={(event) => setCustomInput(event.target.value)}
                    placeholder="Type your topic and press Enter"
                    className="h-10 min-w-[280px] flex-1 rounded-control border border-border-strong bg-surface-2 px-3 text-[14px] text-text placeholder:text-text-faint"
                  />
                  <select
                    value={customCategory}
                    onChange={(event) => setCustomCategory(event.target.value)}
                    aria-label="Custom topic category"
                    className="h-10 rounded-control border border-border-strong bg-surface-2 px-3 text-[14px] text-text"
                  >
                    {rubric.categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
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
                  disabled={!topic}
                  onClick={() => setPhase("timing")}
                >
                  Continue
                </Button>
                {!isRepeatPreset && (
                  <Button
                    variant="secondary"
                    kbd="R"
                    disabled={skipUi.disabled}
                    onClick={() => void handleSkipTopic()}
                  >
                    {skipUi.label}
                  </Button>
                )}
                {!isRepeatPreset && (
                  <Button variant="secondary" kbd="W" onClick={() => setCustomMode(true)}>
                    Write my own
                  </Button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    );
  }

  if (phase === "timing") {
    const speakAmber =
      speakTargetSeconds !== null
        ? Math.min(thresholds.amber_warning_seconds, Math.floor(speakTargetSeconds / 2))
        : 0;

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="m-0 text-[28px] font-semibold text-text">Set session timers</h1>
          <Button variant="ghost" size="sm" kbd="Esc" onClick={() => setPhase("topic")}>
            Change topic
          </Button>
        </div>

        <Panel compact className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-text-muted">
            <span>{topic?.category}</span>
            {topic?.id && <span className="tabular-nums text-text-faint">{topic.id}</span>}
            {isRepeatPreset && (
              <span className="rounded-pill border border-cue/60 bg-cue/16 px-2 py-0.5 text-[11px] font-medium text-cue">
                Repeat of session #{presetTopic?.repeatOfSessionNumber ?? ""}
              </span>
            )}
          </div>
          <div className="text-[18px] font-semibold leading-snug text-text">{topic?.text}</div>
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <TimePicker
            title="Research time"
            presets={RESEARCH_PRESETS}
            value={researchLength}
            onChange={setResearchLength}
            summary={
              researchLength === null
                ? "No timer. Research at your own pace and start speaking when you are ready."
                : `Counts down from ${formatClock(researchLength)}, then the count-in starts by itself.`
            }
          />
          <TimePicker
            title="Speaking time"
            presets={SPEAK_PRESETS}
            value={speakTargetSeconds}
            onChange={setSpeakTargetSeconds}
            summary={
              speakTargetSeconds === null
                ? "No limit. A stopwatch counts up until you stop."
                : `Counts down from ${formatClock(speakTargetSeconds)} and turns amber at ${formatClock(speakAmber)}.`
            }
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" kbd="Enter" onClick={enterResearch}>
            Start research
          </Button>
          <Button variant="secondary" kbd="S" onClick={enterCountIn}>
            Skip research &amp; speak now
          </Button>
        </div>
      </div>
    );
  }

  if (phase === "research") {
    const researchTimer =
      researchLength !== null
        ? countdownState(
            researchElapsed,
            researchLength,
            Math.min(thresholds.amber_warning_seconds, Math.floor(researchLength / 2)),
          )
        : null;

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-[12px] font-medium text-text-muted">
              <span>{topic?.category}</span>
              {topic?.id && <span className="tabular-nums text-text-faint">{topic.id}</span>}
            </div>
            <h1 className="m-0 text-[20px] font-semibold text-text">{topic?.text}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setPhase("timing")}>
              Change timers
            </Button>
            <Button variant="primary" kbd="S" onClick={enterCountIn}>
              Start speaking now
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            {researchTimer && researchLength !== null ? (
              <Panel className="flex flex-col gap-3">
                <TimerDisplay
                  label={researchTimer.label}
                  phase={researchTimer.phase}
                  size="research"
                />
                <TimeBar
                  elapsedSeconds={researchElapsed}
                  targetSeconds={researchLength}
                  phase={researchTimer.phase}
                />
                {!researchPreviewReady && (
                  <div className="text-[12px] text-text-faint">
                    Waiting for camera preview before starting timer…
                  </div>
                )}
              </Panel>
            ) : (
              <Panel className="flex flex-col gap-2">
                <div className="text-[12px] font-medium text-text-muted">Research time</div>
                <div className="text-[32px] font-light leading-tight text-text">No timer</div>
                <div className="tabular-nums text-[13px] text-text-muted">
                  Elapsed {formatClock(researchElapsed)}
                </div>
                <p className="m-0 pt-1 text-[13px] text-text-muted">
                  Take as long as you need. Click Start speaking now when ready.
                </p>
              </Panel>
            )}

            <div className="flex flex-col gap-2">
              <Stage className="aspect-video w-full">
                <CameraCanvas frame={frame} mirrored />
              </Stage>
              <LevelMeter dbfs={micDbfs} />
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Panel className="flex flex-col gap-2">
              <label htmlFor="research-notes" className="text-[12px] font-medium text-text-muted">
                Research notes
              </label>
              <textarea
                id="research-notes"
                value={researchNotes}
                onChange={(event) => setResearchNotes(event.target.value)}
                placeholder={notesPlaceholder}
                className="min-h-[190px] w-full resize-y rounded-control border border-border bg-bg p-3 text-[14px] leading-[1.5] text-text placeholder:text-text-faint"
              />
              <div
                className={`text-[12px] font-medium ${
                  planStatus.valid ? "text-done" : "text-amber"
                }`}
              >
                {planStatus.message}
              </div>
            </Panel>

            <TechniqueCard
              categoryRow={categoryTechniqueRow}
              techniques={rubric.techniques.techniques}
              collapsed={techniqueCollapsed}
              onToggleCollapse={() => setTechniqueCollapsed((prev) => !prev)}
            />

            {previousFocus && (
              <Panel compact className="flex flex-col gap-2">
                <div className="text-[12px] font-medium text-text-muted">Yesterday's focus</div>
                <div className="text-[14px] text-text">{previousFocus.text}</div>
                {previousFocus.itemIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {previousFocus.itemIds.map((itemId) => {
                      const def = itemsById.get(itemId);
                      return (
                        <span
                          key={itemId}
                          className="inline-flex h-6 items-center gap-1.5 rounded-pill border border-cue/60 bg-cue/16 px-2.5 text-[12px] font-medium text-text"
                        >
                          <span className="tabular-nums text-cue">{itemId}</span>
                          <span>{def?.label ?? itemId}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </Panel>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (phase === "countin") {
    const total = thresholds.count_in_seconds;
    return (
      <div className="relative flex h-full w-full flex-col items-center justify-end overflow-hidden bg-bg pb-12 text-center">
        <StageDoor open={Math.min(1, (total - countInLeft + 1) / total)} className="absolute inset-0" />
        <div
          key={countInLeft}
          role="timer"
          className="count-in-digit tabular-nums relative text-[128px] leading-none font-semibold tracking-[-0.04em] text-text"
        >
          {countInLeft}
        </div>
        <div className="relative mt-3 text-[16px] text-text">Recording starts…</div>
        <div className="relative mt-4 flex items-center gap-2 text-[13px] text-text">
          <Button variant="secondary" size="sm" kbd="Esc" onClick={() => setPhase("research")}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  if (phase === "speak") {
    const effectiveCapSeconds = effectiveRecordingCapSeconds(
      speakTargetSeconds,
      thresholds.max_recording_seconds,
    );
    const speakTimer =
      speakTargetSeconds !== null
        ? countdownState(
            speakElapsed,
            speakTargetSeconds,
            Math.min(thresholds.amber_warning_seconds, Math.floor(speakTargetSeconds / 2)),
          )
        : elapsedTimerState(speakElapsed);

    return (
      <div className="flex h-full w-full flex-col items-center justify-between gap-4 bg-bg p-3 md:p-6">
        <div className="flex min-h-0 w-full flex-1 items-center justify-center">
          <Stage
            live={recordingLive}
            className="h-full w-full max-w-[1280px] md:aspect-video md:h-auto md:max-h-full"
          >
            <CameraCanvas frame={frame} mirrored />

            {recordingError ? (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/80 p-6">
                <Panel className="flex max-w-[480px] flex-col gap-4 border-tally">
                  <div className="text-[16px] font-semibold text-text">
                    Could not start recording
                  </div>
                  <p className="m-0 text-[13px] leading-[1.5] text-text-muted">
                    {recordingError}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setRecordingError(null);
                        setRecordingAttempt((n) => n + 1);
                      }}
                    >
                      Retry recording
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      kbd="Esc"
                      onClick={() => {
                        setRecordingError(null);
                        setPhase("research");
                      }}
                    >
                      Back to research
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setRecordingError(null);
                        setReturnPhaseAfterDevice("research");
                        setPhase("device");
                      }}
                    >
                      Check camera &amp; mic
                    </Button>
                  </div>
                </Panel>
              </div>
            ) : (
              !recordingLive && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-[16px] text-text">
                  Starting camera…
                </div>
              )
            )}

            {recordingLive && (
              <div className="absolute top-4 left-4 inline-flex items-center gap-2 rounded-pill bg-bg/85 px-3 py-1 text-[12px] font-medium text-text">
                <span className="tally-dot-pulse h-2 w-2 rounded-pill bg-tally" />
                <span>Recording</span>
              </div>
            )}

            <div className="absolute top-14 right-4 left-4 rounded-control bg-bg/75 px-3 py-1.5 text-[14px] text-text md:top-4 md:left-auto md:max-w-[440px] md:text-right">
              {topic?.text}
            </div>

            {capWarningVisible && effectiveCapSeconds > 0 && (
              <div className="absolute top-14 left-1/2 -translate-x-1/2 rounded-control border border-amber bg-surface-3 px-4 py-2 text-[13px] font-medium text-text">
                Recording stops at {formatClock(effectiveCapSeconds)}.
              </div>
            )}

            {disconnectBanner && (
              <div className="absolute top-24 left-1/2 -translate-x-1/2 rounded-control border border-tally bg-surface-3 px-4 py-2 text-[13px] font-medium text-text">
                {disconnectBanner}
              </div>
            )}

            <div className="stage-scrim absolute inset-x-0 bottom-0 flex flex-col items-start justify-between gap-4 px-4 pt-16 pb-6 md:flex-row md:items-end md:px-6">
              <div className="flex flex-col gap-1">
                {speakTargetSeconds === null && (
                  <span className="text-[12px] font-medium text-text-muted">No time limit</span>
                )}
                <TimerDisplay
                  label={speakTimer.label}
                  phase={speakTimer.phase}
                  size="speak"
                />
              </div>

              <div className="flex gap-2 md:flex-col md:items-end">
                <button
                  type="button"
                  disabled={!recordingLive}
                  onClick={() => {
                    void api.markHotkey("intro").then((markMs) => {
                      setMarks((prev) => applyMark(prev, "intro", markMs));
                    });
                  }}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-control border min-h-10 px-3 py-1.5 text-[13px] font-medium disabled:opacity-40 md:min-h-0 ${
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
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-control border min-h-10 px-3 py-1.5 text-[13px] font-medium disabled:opacity-40 md:min-h-0 ${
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

            {speakTargetSeconds !== null && (
              <TimeBar
                elapsedSeconds={speakElapsed}
                targetSeconds={speakTargetSeconds}
                phase={speakTimer.phase}
                isOvertime={speakTimer.isOvertime}
                className="absolute inset-x-0 bottom-0"
              />
            )}
          </Stage>
        </div>

        <div className="flex items-center justify-center">
          {!recordingError && (
            <Button variant="danger" kbd="Space" onClick={() => void finishRecording(null)}>
              Stop
            </Button>
          )}
        </div>
      </div>
    );
  }

  const currentIdx = savingSteps.findIndex((s) => s.key === savingStage);

  return (
    <div className="flex min-h-[540px] items-center justify-center">
      <Panel className="w-full max-w-[440px]">
        <h1 className="m-0 text-[20px] font-semibold text-text">
          {saveError ? "Your take is not saved yet" : "Saving your take"}
        </h1>
        <div className="mt-4 flex flex-col gap-3">
          {savingSteps.map((step, idx) => {
            const doneStep = savingStage === "done" || idx < currentIdx;
            const activeStep = savingStage !== "done" && idx === currentIdx;
            return (
              <div key={step.key} className="flex items-center gap-3 text-[14px]">
                <span
                  className={`h-2.5 w-2.5 rounded-pill ${
                    doneStep ? "bg-done" : activeStep ? "bg-cue" : "bg-surface-3"
                  }`}
                />
                <span className={doneStep || activeStep ? "text-text" : "text-text-faint"}>
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
        {saveError && (
          <div className="mt-6 flex flex-col gap-4 border-t border-border pt-5">
            <p role="alert" className="m-0 text-[14px] text-text">
              {saveError}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => void finishRecording(null)}>
                Try saving again
              </Button>
              <Button variant="ghost" onClick={() => setPhase("research")}>
                Discard and go back
              </Button>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
