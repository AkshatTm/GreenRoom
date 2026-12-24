import type { PassId, RubricBundle, TopicEntry } from "@/lib/config";
import type { Ratings } from "@/lib/scoring";

export type AppError = {
  code: string;
  message: string;
};

export type MigrationStatus = {
  state: "idle" | "running" | "done" | "error";
  copiedBytes: number;
  totalBytes: number;
  currentFile: string;
  migratedSessions: number;
  error: string | null;
};

export type CategoryCoverage = {
  category: string;
  done: number;
  total: number;
};

export type OfferedTopicView = {
  topic: TopicEntry;
  skipsUsed: number;
  skipsLeft: number;
  categoryFilter: string | null;
};

export type TopicState = {
  cycle: number;
  done: number;
  total: number;
  perCategory: CategoryCoverage[];
  offered: OfferedTopicView | null;
  filteredPoolEmpty: boolean;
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
  configFallbackNotices: string[];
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
  transcription?: boolean | null;
  setupCompleted: boolean;
  setupSkipped: boolean;
  maxTopicSkips: number | null;
  includeSchemeInPack: boolean;
  framingGuideDefault: boolean;
  lastPackFolder: string | null;
  configUpgradeNotice: string | null;
};

export type SettingsPatch = Partial<AppSettings>;

export type MicLevelSample = {
  dbfs: number;
  rms: number;
};

export type RecordingStopInput = {
  topic: string;
  topicCategory: string;
  topicSource?: "bank" | "custom" | "repeat";
  topicId?: string | null;
  customCategory?: string | null;
  repeatOfSessionId?: string | null;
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

export type FocusDone = "yes" | "partly" | "no" | "skipped";

export type SessionSummaryRow = {
  id: string;
  sessionNumber: number;
  createdAt: string;
  localDate: string;
  topic: string;
  topicCategory: string;
  topicId: string | null;
  topicSource: "bank" | "custom" | "repeat" | "legacy";
  schemeVersion: number;
  recordingDurationMs: number;
  status: SessionStatus;
  overallSelfScore: number | null;
  umUhPerMin: number | null;
  wpmOverall: number | null;
  timekeeperTotal: number | null;
  nextFocus: string | null;
};

export type ReviewRecord = {
  pass: PassId;
  ratings: Ratings;
  redFlags: string[];
  notes: string;
  notesByPillar: Record<string, string>;
  selfScore: number;
  schemeVersion: number;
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
  topicId: string | null;
  topicSource: "bank" | "custom" | "repeat" | "legacy";
  topicCycle: number | null;
  topicSkips: number;
  repeatOfSessionId: string | null;
  schemeVersion: number;
  planLine: string | null;
  stance: string | null;
  plannedTechniques: string[];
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
  previousFocusItemIds: string[];
  focusDone: FocusDone | null;
  focusNote: string | null;
  nextFocus: string | null;
  nextFocusItemIds: string[];
  transcriptRevealedAt: string | null;
  reviews: ReviewRecord[];
  overallSelfScore: number | null;
  job: JobInfo | null;
};

export type SyncSession = Omit<
  SessionDetail,
  | "sessionNumber"
  | "recordingFile"
  | "recordingAbsPath"
  | "peaks"
  | "cameraName"
  | "micName"
  | "encoder"
  | "overallSelfScore"
  | "job"
>;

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

export type ComputedBands = {
  pace: number | null;
  um_uh: number | null;
  repeats_false_starts: number | null;
  long_pauses: number | null;
};

export type TimekeeperScore = {
  duration: number;
  intro: number;
  conclusion: number;
  total: number;
};

export type AutoRedFlags = {
  rf_c4: boolean;
  rf_c5: boolean;
};

export type ComputedScores = {
  no_speech_detected: boolean;
  bands: ComputedBands;
  timekeeper: TimekeeperScore;
  auto_flags: AutoRedFlags;
};

export type ManualPillarPct = {
  queen: number;
  prince: number;
  princess: number;
  queenRaw: number;
  queenMax: number;
  princeRaw: number;
  princeMax: number;
  princessRaw: number;
  princessMax: number;
};

export type PackExportResult = {
  folder: string;
  reportPath: string;
  audioPath: string;
  schemePath: string | null;
  audioFormat: string;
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
  candidate_total: number;
  candidate_fillers_per_min: number;
  repeat_count: number;
  false_start_count: number;
  repeats_false_starts_per_min: number;
  long_pauses: LongPause[];
  long_pause_count: number;
  longest_pause_s: number | null;
  longest_pause_at_s: number | null;
  pauses_over_3s: number;
  intro_duration_s: number | null;
  conclusion_duration_s: number | null;
  body_duration_s: number;
  overtime_s: number;
  undertime_s: number;
  computed: ComputedScores | null;
};

export type SessionResults = {
  metrics: SessionMetrics;
  computed: ComputedScores | null;
  manualPct: ManualPillarPct | null;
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
  schemeVersion: number;
  umUhPerMin: number | null;
  candidateFillersPerMin: number | null;
  repeatsFalseStartsPerMin: number | null;
  wpmOverall: number | null;
  longPauseCount: number | null;
  selfScore: number | null;
  queenPct: number | null;
  princePct: number | null;
  princessPct: number | null;
  timekeeperTotal: number | null;
};

export type ProgressData = {
  streakDays: number;
  sessionsThisWeek: number;
  latestFocus: string | null;
  latestFocusItemIds: string[];
  topicCycle: number;
  topicsDone: number;
  topicsTotal: number;
  perCategory: CategoryCoverage[];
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
  reason: "user" | "cap" | "disconnected" | "failed";
  durationMs: number;
  error?: string | null;
};

export type GreenRoomApi = {
  appInfo(): Promise<AppInfo>;
  getMigrationStatus(): Promise<MigrationStatus>;
  getRubric(): Promise<RubricBundle>;
  getTopicState(): Promise<TopicState>;
  drawTopic(categoryFilter: string | null, isSkip: boolean): Promise<TopicState>;
  listDevices(): Promise<DevicesResponse>;
  reprobeEncoder(): Promise<string>;
  getSettings(): Promise<AppSettings>;
  saveSettings(patch: SettingsPatch): Promise<AppSettings>;
  startPreview(onFrame: (jpegBytes: Uint8Array) => void): Promise<void>;
  stopPreview(): Promise<void>;
  startMicMeter(onLevel: (sample: MicLevelSample) => void): Promise<void>;
  stopMicMeter(): Promise<void>;
  startRecording(
    onFrame: (jpegBytes: Uint8Array) => void,
    maxRecordingSeconds?: number,
  ): Promise<void>;
  markHotkey(kind: "intro" | "conclusion"): Promise<number>;
  stopRecording(
    input: RecordingStopInput,
    onStage?: (stage: SavingStageEvent) => void,
  ): Promise<string>;
  listSessions(): Promise<SessionSummaryRow[]>;
  getSession(id: string): Promise<SessionDetail>;
  saveReview(
    id: string,
    pass: PassId,
    ratings: Ratings,
    redFlags: string[],
    notes: Record<string, string>,
  ): Promise<SessionDetail>;
  saveFocusCheck(id: string, done: FocusDone, note: string): Promise<SessionDetail>;
  getResults(id: string): Promise<SessionResults>;
  setNextFocus(id: string, text: string, itemIds: string[]): Promise<SessionDetail>;
  retryProcessing(id: string): Promise<void>;
  buildReport(id: string): Promise<string>;
  saveReportAs(id: string): Promise<string | null>;
  saveEvaluatorPack(id: string): Promise<PackExportResult | null>;
  copyReport(id: string): Promise<void>;
  getProgress(): Promise<ProgressData>;
  waitForGoogleCode(authorizeUrl: string): Promise<string>;
  syncExport(): Promise<SyncSession[]>;
  syncImport(session: SyncSession): Promise<void>;
  deleteSession(id: string): Promise<void>;
  deleteLegacySessions(): Promise<number>;
  asrStatus(): Promise<AsrStatus>;
  asrSetup(onEvent: (event: AsrSetupEvent) => void): Promise<void>;
  asrSelfTest(): Promise<AsrSelfTestResult>;
  openDataFolder(): Promise<void>;
  openConfigFolder(): Promise<void>;
  openSessionFolder(id: string): Promise<void>;
  openPackFolder(): Promise<void>;
  openWindowsPrivacySettings(kind: "camera" | "microphone"): Promise<void>;
  resolveMediaUrl(absPath: string): string;
  onMigrationProgress(handler: (status: MigrationStatus) => void): Promise<() => void>;
  onJobUpdate(handler: (event: JobUpdateEvent) => void): Promise<() => void>;
  onRecordingStarted(handler: (event: RecordingStartedEvent) => void): Promise<() => void>;
  onRecordingStopped(handler: (event: RecordingStoppedEvent) => void): Promise<() => void>;
  onAsrStatus(handler: (status: AsrStatus) => void): Promise<() => void>;
};
