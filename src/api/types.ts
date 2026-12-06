import type { PassId } from "@/lib/config";
import type { Ratings } from "@/lib/scoring";

export type AppError = {
  code: string;
  message: string;
};

export type AppInfo = {
  version: string;
  dataDir: string;
  configDir: string;
  encoder: string;
  setupCompleted: boolean;
  setupSkipped: boolean;
  gpuName: string | null;
  driverVersion: string | null;
};

export type DeviceInfo = {
  name: string;
  altName: string | null;
};

export type DevicesResponse = {
  cameras: DeviceInfo[];
  mics: DeviceInfo[];
  micMeterFallback: boolean;
  cameraFallbackNotice: string | null;
  micFallbackNotice: string | null;
};

export type AppSettings = {
  cameraName: string | null;
  micName: string | null;
  resolution: "720p" | "1080p";
  fps: number;
  encoder: string | null;
  asrModel: "small" | "medium" | "turbo" | "large";
  asrDevice: "cuda" | "cpu";
  setupCompleted: boolean;
  setupSkipped: boolean;
};

export type SettingsPatch = Partial<AppSettings>;

export type MicLevelSample = {
  dbfs: number;
  rms: number;
};

export type RecordingStopInput = {
  topic: string;
  topicCategory: string;
  researchNotes: string;
  researchSeconds: number;
  targetSeconds: number;
};

export type SavingStageEvent = {
  stage: "finalising" | "extracting_audio" | "building_waveform" | "done";
};

export type SessionStatus =
  | "recorded"
  | "processing"
  | "processed"
  | "reviewed"
  | "exported"
  | "error";

export type JobState = "queued" | "transcribing" | "computing" | "done" | "error";

export type FocusDone = "yes" | "no" | "skipped";

export type SessionSummaryRow = {
  id: string;
  sessionNumber: number;
  createdAt: string;
  localDate: string;
  topic: string;
  topicCategory: string;
  recordingDurationMs: number;
  status: SessionStatus;
  overallSelfScore: number | null;
  umUhPerMin: number | null;
  wpmOverall: number | null;
  nextFocus: string | null;
};

export type ReviewRecord = {
  pass: PassId;
  ratings: Ratings;
  notes: string;
  selfScore: number;
  completedAt: string;
};

export type JobInfo = {
  id: number;
  sessionId: string;
  state: JobState;
  errorMessage: string | null;
  progress: number | null;
  etaSeconds: number | null;
  createdAt: string;
  updatedAt: string;
};

export type SessionDetail = {
  id: string;
  sessionNumber: number;
  createdAt: string;
  localDate: string;
  topic: string;
  topicCategory: string;
  researchSeconds: number;
  targetSeconds: number;
  researchNotes: string;
  recordingFile: string;
  recordingAbsPath: string;
  peaks: Array<[number, number]>;
  recordingDurationMs: number;
  introMarkMs: number | null;
  conclusionMarkMs: number | null;
  marksInvalid: boolean;
  cameraName: string;
  micName: string;
  encoder: string;
  status: SessionStatus;
  previousFocus: string | null;
  focusDone: FocusDone | null;
  focusNote: string | null;
  nextFocus: string | null;
  transcriptRevealedAt: string | null;
  reviews: ReviewRecord[];
  overallSelfScore: number | null;
  job: JobInfo | null;
};

export type WordTiming = {
  word: string;
  start: number;
  end: number;
};

export type TranscriptSegment = {
  text: string;
  start: number;
  end: number;
};

export type LongPause = {
  at_s: number;
  length_s: number;
};

export type SessionMetrics = {
  speaking_duration_s: number;
  start_delay_s: number;
  total_words: number;
  wpm_overall: number;
  wpm_by_minute: number[];
  um_uh_count: number;
  um_uh_per_min: number;
  candidate_filler_counts: Record<string, number>;
  candidate_fillers_per_min: number;
  repeat_count: number;
  false_start_count: number;
  long_pauses: LongPause[];
  long_pause_count: number;
  longest_pause_s: number | null;
  longest_pause_at_s: number | null;
  intro_duration_s: number | null;
  conclusion_duration_s: number | null;
  body_duration_s: number;
  overtime_s: number;
  undertime_s: number;
};

export type SessionResults = {
  metrics: SessionMetrics;
  words: WordTiming[];
  segments: TranscriptSegment[];
  asrDevice: string;
  asrModel: string;
  asrDtype: string;
  asrSeconds: number;
  audioSeconds: number;
  cpuFallbackNotice: boolean;
};

export type ProgressPoint = {
  sessionNumber: number;
  localDate: string;
  umUhPerMin: number | null;
  candidateFillersPerMin: number | null;
  wpmOverall: number | null;
  longPauseCount: number | null;
  selfScore: number | null;
};

export type ProgressData = {
  streakDays: number;
  sessionsThisWeek: number;
  latestFocus: string | null;
  points: ProgressPoint[];
};

export type AsrStatus = {
  envReady: boolean;
  modelReady: boolean;
  workerRunning: boolean;
  modelLoaded: boolean;
  device: string | null;
  gpuName: string | null;
  driverVersion: string | null;
  model: string | null;
  lastError: string | null;
};

export type AsrSetupEvent = {
  step: "driver" | "env" | "model" | "selftest" | "done" | "error";
  status: "running" | "done" | "warning" | "error";
  progress: number | null;
  message: string;
  sizeLabel?: string;
};

export type AsrSelfTestResult = {
  passed: boolean;
  device: string;
  model: string;
  dtype: string;
  seconds: number;
  words: WordTiming[];
  transcriptText: string;
};

export type JobUpdateEvent = {
  sessionId: string;
  state: JobState;
  progress?: number | null;
  etaSeconds?: number | null;
  errorMessage?: string | null;
};

export type RecordingStartedEvent = {
  t0Ms: number;
};

export type RecordingStoppedEvent = {
  reason: "user" | "cap" | "disconnected";
  durationMs: number;
};

export type SpeakMirrorApi = {
  appInfo(): Promise<AppInfo>;
  listDevices(): Promise<DevicesResponse>;
  reprobeEncoder(): Promise<string>;
  getSettings(): Promise<AppSettings>;
  saveSettings(patch: SettingsPatch): Promise<AppSettings>;
  startPreview(onFrame: (jpegBytes: Uint8Array) => void): Promise<void>;
  stopPreview(): Promise<void>;
  startMicMeter(onLevel: (sample: MicLevelSample) => void): Promise<void>;
  stopMicMeter(): Promise<void>;
  startRecording(onFrame: (jpegBytes: Uint8Array) => void): Promise<void>;
  markHotkey(kind: "intro" | "conclusion"): Promise<number>;
  stopRecording(
    input: RecordingStopInput,
    onStage?: (stage: SavingStageEvent) => void,
  ): Promise<string>;
  listSessions(): Promise<SessionSummaryRow[]>;
  getSession(id: string): Promise<SessionDetail>;
  saveReview(id: string, pass: PassId, ratings: Ratings, notes: string): Promise<SessionDetail>;
  saveFocusCheck(id: string, done: FocusDone, note: string): Promise<SessionDetail>;
  getResults(id: string): Promise<SessionResults>;
  setNextFocus(id: string, text: string): Promise<SessionDetail>;
  retryProcessing(id: string): Promise<void>;
  buildReport(id: string): Promise<string>;
  saveReportAs(id: string): Promise<string | null>;
  copyReport(id: string): Promise<void>;
  getProgress(): Promise<ProgressData>;
  deleteSession(id: string): Promise<void>;
  asrStatus(): Promise<AsrStatus>;
  asrSetup(onEvent: (event: AsrSetupEvent) => void): Promise<void>;
  asrSelfTest(): Promise<AsrSelfTestResult>;
  openDataFolder(): Promise<void>;
  openConfigFolder(): Promise<void>;
  openSessionFolder(id: string): Promise<void>;
  openWindowsPrivacySettings(kind: "camera" | "microphone"): Promise<void>;
  resolveMediaUrl(absPath: string): string;
  onJobUpdate(handler: (event: JobUpdateEvent) => void): Promise<() => void>;
  onRecordingStarted(handler: (event: RecordingStartedEvent) => void): Promise<() => void>;
  onRecordingStopped(handler: (event: RecordingStoppedEvent) => void): Promise<() => void>;
  onAsrStatus(handler: (status: AsrStatus) => void): Promise<() => void>;
};
