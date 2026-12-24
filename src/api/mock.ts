import {
  allItemIds,
  defaultRubric,
  defaultTopics,
  itemIdsForPass,
  topicCategoryOrder,
  type PassId,
} from "@/lib/config";
import { mergeRatings, selfScore, type Ratings } from "@/lib/scoring";
import { formatClock } from "@/lib/timer";
import { parsePlanLine } from "@/lib/topics";
import type {
  AppInfo,
  AppSettings,
  AsrSelfTestResult,
  AsrSetupEvent,
  AsrStatus,
  DevicesResponse,
  FocusDone,
  GreenRoomApi,
  JobUpdateEvent,
  MicLevelSample,
  MigrationStatus,
  PackExportResult,
  ProgressData,
  RecordingStartedEvent,
  RecordingStopInput,
  RecordingStoppedEvent,
  SavingStageEvent,
  SessionDetail,
  SessionResults,
  SessionSummaryRow,
  SettingsPatch,
  TopicState,
  WordTiming,
} from "./types";

function makePeaks(count: number): Array<[number, number]> {
  const peaks: Array<[number, number]> = [];
  for (let i = 0; i < count; i += 1) {
    const wave = Math.abs(Math.sin(i * 0.045) * Math.cos(i * 0.011));
    const amp = 0.12 + wave * 0.72;
    peaks.push([-amp, amp]);
  }
  return peaks;
}

const sampleWords: WordTiming[] = [
  { word: "So", start: 1.2, end: 1.45 },
  { word: "[UM]", start: 1.5, end: 1.82 },
  { word: "today", start: 1.9, end: 2.32 },
  { word: "I", start: 2.35, end: 2.48 },
  { word: "want", start: 2.5, end: 2.75 },
  { word: "to", start: 2.78, end: 2.9 },
  { word: "talk", start: 2.95, end: 3.25 },
  { word: "about", start: 3.3, end: 3.65 },
  { word: "whether", start: 3.7, end: 4.1 },
  { word: "remote", start: 4.15, end: 4.55 },
  { word: "work", start: 4.6, end: 4.95 },
  { word: "makes", start: 5.0, end: 5.32 },
  { word: "teams", start: 5.35, end: 5.7 },
  { word: "more", start: 5.75, end: 6.0 },
  { word: "productive.", start: 6.05, end: 6.7 },
  { word: "Like", start: 9.2, end: 9.52 },
  { word: "when", start: 9.58, end: 9.85 },
  { word: "you", start: 9.9, end: 10.08 },
  { word: "know", start: 10.12, end: 10.4 },
  { word: "we", start: 10.48, end: 10.65 },
  { word: "we", start: 10.72, end: 10.9 },
  { word: "started", start: 10.95, end: 11.4 },
  { word: "working", start: 11.45, end: 11.88 },
  { word: "from", start: 11.92, end: 12.18 },
  { word: "home,", start: 12.22, end: 12.65 },
  { word: "prod-", start: 12.75, end: 13.05 },
  { word: "productivity", start: 13.12, end: 13.85 },
  { word: "jumped", start: 13.9, end: 14.3 },
  { word: "at", start: 14.35, end: 14.5 },
  { word: "first.", start: 14.55, end: 15.0 },
  { word: "[UH]", start: 15.9, end: 16.28 },
  { word: "basically", start: 16.35, end: 16.95 },
  { word: "the", start: 17.0, end: 17.18 },
  { word: "the", start: 17.24, end: 17.42 },
  { word: "main", start: 17.48, end: 17.82 },
  { word: "reason", start: 17.88, end: 18.32 },
  { word: "was", start: 18.38, end: 18.6 },
  { word: "fewer", start: 18.65, end: 19.05 },
  { word: "interruptions", start: 19.1, end: 19.95 },
  { word: "during", start: 20.0, end: 20.38 },
  { word: "deep", start: 20.42, end: 20.75 },
  { word: "work.", start: 20.8, end: 21.3 },
];

const sampleSegments = [
  {
    text: "So [UM] today I want to talk about whether remote work makes teams more productive.",
    start: 1.2,
    end: 6.7,
  },
  {
    text: "Like when you know we we started working from home, prod- productivity jumped at first.",
    start: 9.2,
    end: 15.0,
  },
  {
    text: "[UH] basically the the main reason was fewer interruptions during deep work.",
    start: 15.9,
    end: 21.3,
  },
];

function fullPassRatings(pass: PassId, value: number, overrides: Ratings = {}): Ratings {
  const base = Object.fromEntries(itemIdsForPass(pass).map((id) => [id, value]));
  return { ...base, ...overrides };
}

function buildInitialSessions(): Map<string, SessionDetail> {
  const peaks = makePeaks(2000);
  const s1Audio = fullPassRatings("audio", 1, { A2: 2, A8: 2, A10: 0 });
  const s1Video = fullPassRatings("video", 1, { B1: 2, B5: 0, B8: 0 });
  const s1Both = fullPassRatings("both", 1, { C2: 2, C6: 0 });

  const s2Audio = fullPassRatings("audio", 1, { A1: 2, A3: 2, A5: 2, A8: 2, A14: 2, A17: 2, A6: 0 });
  const s2Video = fullPassRatings("video", 1, { B1: 2, B3: 2, B4: 2, B8: 2, B14: 2, B6: 0 });
  const s2Both = fullPassRatings("both", 1, { C1: 2, C2: 2, C5: 2, C8: 2, C9: 2, C10: 2 });

  const s3Audio = fullPassRatings("audio", 2, { A2: 1, A6: 1, A7: 1, A9: 1, A15: 1, A16: 1 });
  const s3Video = fullPassRatings("video", 2, { B2: 1, B5: 1, B6: 1, B7: 1, B10: 1, B12: 1, B13: 1 });
  const s3Both = fullPassRatings("both", 2, { C3: 1, C5: 1, C7: 1 });

  const list: SessionDetail[] = [
    {
      id: "mock-session-1",
      sessionNumber: 1,
      createdAt: "2026-12-03T14:15:00Z",
      localDate: "2026-12-03",
      topic: "Will artificial intelligence create more jobs than it destroys?",
      topicCategory: "Technology",
      topicId: null,
      topicSource: "legacy",
      topicCycle: null,
      topicSkips: 0,
      repeatOfSessionId: null,
      schemeVersion: 0,
      planLine: null,
      stance: null,
      plannedTechniques: [],
      researchSeconds: 180,
      targetSeconds: 300,
      researchNotes: "1. Historical automation created new categories.\n2. Pace of AI adoption is faster.\n3. Reskilling gap matters most.",
      recordingFile: "sessions/mock-session-1/recording.mp4",
      recordingAbsPath: "",
      peaks,
      recordingDurationMs: 288000,
      introMarkMs: 44000,
      conclusionMarkMs: 242000,
      marksInvalid: false,
      cameraName: "Integrated Camera",
      micName: "Microphone Array (Realtek)",
      encoder: "h264_nvenc",
      status: "exported",
      previousFocus: null,
      previousFocusItemIds: [],
      focusDone: "skipped",
      focusNote: "",
      nextFocus: "Pause silently for one beat instead of saying um at transitions.",
      nextFocusItemIds: ["A6", "A7"],
      transcriptRevealedAt: "2026-12-03T14:35:00Z",
      reviews: [
        {
          pass: "audio",
          ratings: s1Audio,
          redFlags: [],
          notes: "Rushed the opening and used um between points.",
          notesByPillar: {},
          selfScore: 68,
          schemeVersion: 0,
          completedAt: "2026-12-03T14:22:00Z",
        },
        {
          pass: "video",
          ratings: s1Video,
          redFlags: [],
          notes: "Looked away whenever searching for an example.",
          notesByPillar: {},
          selfScore: 72,
          schemeVersion: 0,
          completedAt: "2026-12-03T14:28:00Z",
        },
        {
          pass: "both",
          ratings: s1Both,
          redFlags: [],
          notes: "Argument structure worked once past the intro.",
          notesByPillar: {},
          selfScore: 76,
          schemeVersion: 0,
          completedAt: "2026-12-03T14:35:00Z",
        },
      ],
      overallSelfScore: 72,
      job: {
        id: 1,
        sessionId: "mock-session-1",
        state: "done",
        errorMessage: null,
        progress: 1,
        etaSeconds: 0,
        createdAt: "2026-12-03T14:20:00Z",
        updatedAt: "2026-12-03T14:21:00Z",
      },
    },
    {
      id: "mock-session-2",
      sessionNumber: 2,
      createdAt: "2026-12-04T15:00:00Z",
      localDate: "2026-12-04",
      topic: "Data privacy vs. convenience: what are we really trading?",
      topicCategory: "Technology",
      topicId: "t020",
      topicSource: "bank",
      topicCycle: 1,
      topicSkips: 1,
      repeatOfSessionId: null,
      schemeVersion: 1,
      planLine: "Plan: KWA → SPELT + VAP → PEEP | Stance: Default privacy should never require paying extra.",
      stance: "Default privacy should never require paying extra.",
      plannedTechniques: ["KWA", "SPELT", "VAP", "PEEP"],
      researchSeconds: 180,
      targetSeconds: 300,
      researchNotes: "Plan: KWA → SPELT + VAP → PEEP | Stance: Default privacy should never require paying extra.\nConvenience vs control, legal lens, browser tracking defaults.",
      recordingFile: "sessions/mock-session-2/recording.mp4",
      recordingAbsPath: "",
      peaks,
      recordingDurationMs: 312000,
      introMarkMs: 38000,
      conclusionMarkMs: 265000,
      marksInvalid: false,
      cameraName: "Integrated Camera",
      micName: "Microphone Array (Realtek)",
      encoder: "h264_nvenc",
      status: "reviewed",
      previousFocus: "Pause silently for one beat instead of saying um at transitions.",
      previousFocusItemIds: ["A6", "A7"],
      focusDone: "partly",
      focusNote: "Caught myself before two transitions and held the pause.",
      nextFocus: "Keep eyes on the lens during the final sentence of each point.",
      nextFocusItemIds: ["B6", "B7"],
      transcriptRevealedAt: "2026-12-04T15:25:00Z",
      reviews: [
        {
          pass: "audio",
          ratings: s2Audio,
          redFlags: ["RF-A2"],
          notes: "",
          notesByPillar: { queen: "Steadier pace than session 1.", princess: "Good campus example at 1:40." },
          selfScore: selfScore(s2Audio, itemIdsForPass("audio")),
          schemeVersion: 1,
          completedAt: "2026-12-04T15:10:00Z",
        },
        {
          pass: "video",
          ratings: s2Video,
          redFlags: [],
          notes: "",
          notesByPillar: { prince: "Hands visible and calmer." },
          selfScore: selfScore(s2Video, itemIdsForPass("video")),
          schemeVersion: 1,
          completedAt: "2026-12-04T15:17:00Z",
        },
        {
          pass: "both",
          ratings: s2Both,
          redFlags: [],
          notes: "",
          notesByPillar: { general: "Clearer signposting between intro and body." },
          selfScore: selfScore(s2Both, itemIdsForPass("both")),
          schemeVersion: 1,
          completedAt: "2026-12-04T15:25:00Z",
        },
      ],
      overallSelfScore: selfScore(mergeRatings([s2Audio, s2Video, s2Both]), allItemIds()),
      job: {
        id: 2,
        sessionId: "mock-session-2",
        state: "done",
        errorMessage: null,
        progress: 1,
        etaSeconds: 0,
        createdAt: "2026-12-04T15:05:00Z",
        updatedAt: "2026-12-04T15:06:00Z",
      },
    },
    {
      id: "mock-session-3",
      sessionNumber: 3,
      createdAt: "2026-12-05T16:10:00Z",
      localDate: "2026-12-05",
      topic: "Reservation: caste-based or economic criteria?",
      topicCategory: "Politics & governance",
      topicId: "t054",
      topicSource: "bank",
      topicCycle: 1,
      topicSkips: 0,
      repeatOfSessionId: null,
      schemeVersion: 1,
      planLine: "Plan: KWA → VAP + SPELT → PEEP | Stance: Keep social representation while refining creamy-layer criteria.",
      stance: "Keep social representation while refining creamy-layer criteria.",
      plannedTechniques: ["KWA", "VAP", "SPELT", "PEEP"],
      researchSeconds: 180,
      targetSeconds: 300,
      researchNotes: "Plan: KWA → VAP + SPELT → PEEP | Stance: Keep social representation while refining creamy-layer criteria.\nStakeholders: rural students, urban EWS, institutions.",
      recordingFile: "sessions/mock-session-3/recording.mp4",
      recordingAbsPath: "",
      peaks,
      recordingDurationMs: 304000,
      introMarkMs: 42000,
      conclusionMarkMs: 256000,
      marksInvalid: false,
      cameraName: "Integrated Camera",
      micName: "Microphone Array (Realtek)",
      encoder: "h264_nvenc",
      status: "exported",
      previousFocus: "Keep eyes on the lens during the final sentence of each point.",
      previousFocusItemIds: ["B6", "B7"],
      focusDone: "yes",
      focusNote: "Held gaze through the close on two of three points.",
      nextFocus: "Use deliberate 1-2 s pauses before stating key numbers.",
      nextFocusItemIds: ["A6", "C3"],
      transcriptRevealedAt: "2026-12-05T16:32:00Z",
      reviews: [
        {
          pass: "audio",
          ratings: s3Audio,
          redFlags: [],
          notes: "",
          notesByPillar: { queen: "Fillers dropped noticeably.", princess: "Balanced tone on sensitive points." },
          selfScore: selfScore(s3Audio, itemIdsForPass("audio")),
          schemeVersion: 1,
          completedAt: "2026-12-05T16:20:00Z",
        },
        {
          pass: "video",
          ratings: s3Video,
          redFlags: [],
          notes: "",
          notesByPillar: { prince: "Steady eye contact except near the close." },
          selfScore: selfScore(s3Video, itemIdsForPass("video")),
          schemeVersion: 1,
          completedAt: "2026-12-05T16:26:00Z",
        },
        {
          pass: "both",
          ratings: s3Both,
          redFlags: [],
          notes: "",
          notesByPillar: { princess: "Strong opening hook.", general: "Conclusion slightly quick." },
          selfScore: selfScore(s3Both, itemIdsForPass("both")),
          schemeVersion: 1,
          completedAt: "2026-12-05T16:32:00Z",
        },
      ],
      overallSelfScore: selfScore(mergeRatings([s3Audio, s3Video, s3Both]), allItemIds()),
      job: {
        id: 3,
        sessionId: "mock-session-3",
        state: "done",
        errorMessage: null,
        progress: 1,
        etaSeconds: 0,
        createdAt: "2026-12-05T16:15:00Z",
        updatedAt: "2026-12-05T16:16:00Z",
      },
    },
    {
      id: "mock-session-4",
      sessionNumber: 4,
      createdAt: "2026-12-06T11:30:00Z",
      localDate: "2026-12-06",
      topic: "Should coding be compulsory in schools?",
      topicCategory: "Technology",
      topicId: "t026",
      topicSource: "bank",
      topicCycle: 1,
      topicSkips: 0,
      repeatOfSessionId: null,
      schemeVersion: 1,
      planLine: "Plan: KWA → SPELT + VAP → PEEP | Stance: Teach computational thinking early, coding as an elective.",
      stance: "Teach computational thinking early, coding as an elective.",
      plannedTechniques: ["KWA", "SPELT", "VAP", "PEEP"],
      researchSeconds: 180,
      targetSeconds: 300,
      researchNotes: "Plan: KWA → SPELT + VAP → PEEP | Stance: Teach computational thinking early, coding as an elective.\nProblem decomposition, teacher bottleneck, elective vs mandatory.",
      recordingFile: "sessions/mock-session-4/recording.mp4",
      recordingAbsPath: "",
      peaks,
      recordingDurationMs: 295000,
      introMarkMs: 40000,
      conclusionMarkMs: 250000,
      marksInvalid: false,
      cameraName: "Integrated Camera",
      micName: "Microphone Array (Realtek)",
      encoder: "h264_nvenc",
      status: "processed",
      previousFocus: "Use deliberate 1-2 s pauses before stating key numbers.",
      previousFocusItemIds: ["A6", "C3"],
      focusDone: null,
      focusNote: null,
      nextFocus: null,
      nextFocusItemIds: [],
      transcriptRevealedAt: null,
      reviews: [],
      overallSelfScore: null,
      job: {
        id: 4,
        sessionId: "mock-session-4",
        state: "done",
        errorMessage: null,
        progress: 1,
        etaSeconds: 0,
        createdAt: "2026-12-06T11:35:00Z",
        updatedAt: "2026-12-06T11:36:00Z",
      },
    },
  ];

  return new Map(list.map((s) => [s.id, s]));
}

function buildMockResults(): Map<string, SessionResults> {
  const map = new Map<string, SessionResults>();
  const presets: Array<[string, number, number, number, number]> = [
    ["mock-session-1", 154.2, 6.2, 8.4, 3],
    ["mock-session-2", 148.6, 4.9, 6.5, 2],
    ["mock-session-3", 141.8, 3.4, 5.1, 1],
    ["mock-session-4", 138.4, 2.8, 4.2, 1],
  ];
  for (const [id, wpm, umMin, candMin, pauses] of presets) {
    const computed = {
      no_speech_detected: false,
      bands: {
        pace: wpm >= 130 && wpm <= 160 ? 4 : 3,
        um_uh: umMin <= 1 ? 4 : umMin <= 2 ? 3 : umMin <= 4 ? 2 : umMin <= 6 ? 1 : 0,
        repeats_false_starts: 3,
        long_pauses: pauses <= 1 ? 4 : pauses <= 2 ? 3 : 2,
      },
      timekeeper: {
        duration: 3,
        intro: 1,
        conclusion: 1,
        total: 5,
      },
      auto_flags: {
        rf_c4: false,
        rf_c5: false,
      },
    };
    map.set(id, {
      metrics: {
        speaking_duration_s: 298.4,
        start_delay_s: 1.2,
        total_words: Math.round((wpm * 298.4) / 60),
        wpm_overall: wpm,
        wpm_by_minute: [wpm + 6, wpm + 2, wpm - 3, wpm - 1, wpm - 4],
        um_uh_count: Math.round((umMin * 298.4) / 60),
        um_uh_per_min: umMin,
        candidate_filler_counts: { like: 8, so: 6, "you know": 4, basically: 3 },
        candidate_total: 21,
        candidate_fillers_per_min: candMin,
        repeat_count: 3,
        false_start_count: 2,
        repeats_false_starts_per_min: 1.0,
        long_pauses: [{ at_s: 6.7, length_s: 2.5 }],
        long_pause_count: pauses,
        longest_pause_s: 2.5,
        longest_pause_at_s: 6.7,
        pauses_over_3s: 0,
        intro_duration_s: 40.8,
        conclusion_duration_s: 48.0,
        body_duration_s: 209.6,
        overtime_s: id === "mock-session-3" ? 4.0 : 0,
        undertime_s: id === "mock-session-3" ? 0 : 1.6,
        computed,
      },
      computed,
      manualPct:
        id === "mock-session-1"
          ? null
          : {
              queen: 78.1,
              prince: 71.9,
              princess: 85.0,
              queenRaw: 25,
              queenMax: 32,
              princeRaw: 23,
              princeMax: 32,
              princessRaw: 17,
              princessMax: 20,
            },
      words: sampleWords,
      segments: sampleSegments,
      asrDevice: "cuda",
      asrModel: "turbo",
      asrDtype: "float16",
      asrSeconds: 24.6,
      audioSeconds: 298.4,
      cpuFallbackNotice: false,
    });
  }
  return map;
}

const sessions = buildInitialSessions();
const resultsStore = buildMockResults();

let settings: AppSettings = {
  cameraName: "Integrated Camera",
  micName: "Microphone Array (Realtek)",
  resolution: "720p",
  fps: 30,
  encoder: "h264_nvenc",
  asrModel: "turbo",
  asrDevice: "cuda",
  setupCompleted: true,
  setupSkipped: false,
  maxTopicSkips: null,
  includeSchemeInPack: false,
  framingGuideDefault: true,
  lastPackFolder: null,
  configUpgradeNotice: null,
};

const mockUsedTopicIds = new Set<string>(defaultTopics.slice(0, 37).map((t) => t.id));
let mockOffered: { topicId: string; skipsUsed: number; categoryFilter: string | null } | null = {
  topicId: defaultTopics[53].id,
  skipsUsed: 0,
  categoryFilter: null,
};

function buildMockTopicState(): TopicState {
  const maxSkips = settings.maxTopicSkips ?? defaultRubric.thresholds.max_topic_skips;
  const perCategory = topicCategoryOrder.map((category) => {
    const inCat = defaultTopics.filter((t) => t.category === category);
    return {
      category,
      done: inCat.filter((t) => mockUsedTopicIds.has(t.id)).length,
      total: inCat.length,
    };
  });
  const offeredTopic = mockOffered
    ? defaultTopics.find((t) => t.id === mockOffered?.topicId) ?? null
    : null;
  return {
    cycle: 1,
    done: mockUsedTopicIds.size,
    total: defaultTopics.length,
    perCategory,
    offered:
      offeredTopic && mockOffered
        ? {
            topic: offeredTopic,
            skipsUsed: mockOffered.skipsUsed,
            skipsLeft: Math.max(0, maxSkips - mockOffered.skipsUsed),
            categoryFilter: mockOffered.categoryFilter,
          }
        : null,
    filteredPoolEmpty: !offeredTopic && Boolean(mockOffered?.categoryFilter),
  };
}

const migrationListeners = new Set<(status: MigrationStatus) => void>();

let previewInterval: number | null = null;
let micInterval: number | null = null;
let recordingStartedAt: number | null = null;
let activeMarks: { introMs: number | null; conclusionMs: number | null } = {
  introMs: null,
  conclusionMs: null,
};

const jobListeners = new Set<(event: JobUpdateEvent) => void>();
const recStartListeners = new Set<(event: RecordingStartedEvent) => void>();
const recStopListeners = new Set<(event: RecordingStoppedEvent) => void>();
const asrListeners = new Set<(status: AsrStatus) => void>();

function renderMockFrameBytes(tick: number, live: boolean): Promise<Uint8Array> {
  if (typeof document === "undefined") {
    return Promise.resolve(new Uint8Array());
  }
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#161B22";
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = "#1F2630";
    ctx.fillRect(48, 36, 544, 288);
    ctx.strokeStyle = "#2C3542";
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 36, 544, 288);

    const cx = 320 + Math.sin(tick * 0.14) * 18;
    const cy = 152 + Math.cos(tick * 0.1) * 6;
    ctx.fillStyle = "#2F3846";
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + 96, 86, 56, 0, Math.PI, 0);
    ctx.fill();

    ctx.strokeStyle = live ? "#F2555A" : "#3A4555";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(64, 52);
    ctx.lineTo(84, 52);
    ctx.moveTo(64, 52);
    ctx.lineTo(64, 72);
    ctx.moveTo(576, 52);
    ctx.lineTo(556, 52);
    ctx.moveTo(576, 52);
    ctx.lineTo(576, 72);
    ctx.moveTo(64, 308);
    ctx.lineTo(84, 308);
    ctx.moveTo(64, 308);
    ctx.lineTo(64, 288);
    ctx.moveTo(576, 308);
    ctx.lineTo(556, 308);
    ctx.moveTo(576, 308);
    ctx.lineTo(576, 288);
    ctx.stroke();
  }
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(new Uint8Array());
          return;
        }
        blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)));
      },
      "image/jpeg",
      0.82,
    );
  });
}

function startFrameLoop(onFrame: (jpegBytes: Uint8Array) => void, live: boolean) {
  if (previewInterval !== null) {
    window.clearInterval(previewInterval);
    previewInterval = null;
  }
  let tick = 0;
  let busy = false;
  const emit = () => {
    if (busy) return;
    busy = true;
    tick += 1;
    void renderMockFrameBytes(tick, live).then((bytes) => {
      busy = false;
      if (bytes.length > 0) onFrame(bytes);
    });
  };
  emit();
  previewInterval = window.setInterval(emit, 90);
}

function getSortedSessions(): SessionDetail[] {
  return Array.from(sessions.values()).sort((a, b) => b.sessionNumber - a.sessionNumber);
}

function latestNextFocusWithItems(): { text: string | null; itemIds: string[] } {
  for (const session of getSortedSessions()) {
    if (session.nextFocus && session.nextFocus.trim().length > 0) {
      return {
        text: session.nextFocus.trim(),
        itemIds: [...session.nextFocusItemIds],
      };
    }
  }
  return { text: null, itemIds: [] };
}

function latestNextFocus(): string | null {
  return latestNextFocusWithItems().text;
}

export const mockApi: GreenRoomApi = {
  appInfo: async (): Promise<AppInfo> => ({
    version: "4.1.2",
    dataDir: "C:\\Users\\Demo\\AppData\\Roaming\\com.akshattomar.greenroom",
    configDir: "C:\\Users\\Demo\\AppData\\Roaming\\com.akshattomar.greenroom\\config",
    encoder: settings.encoder ?? "h264_nvenc",
    setupCompleted: settings.setupCompleted,
    setupSkipped: settings.setupSkipped,
    gpuName: "NVIDIA GeForce RTX 2050",
    driverVersion: "617.14",
    configFallbackNotices: [],
  }),

  getMigrationStatus: async (): Promise<MigrationStatus> => ({
    state: "idle",
    copiedBytes: 0,
    totalBytes: 0,
    currentFile: "",
    migratedSessions: 0,
    error: null,
  }),

  getRubric: async () => structuredClone(defaultRubric),

  getTopicState: async () => buildMockTopicState(),

  drawTopic: async (categoryFilter: string | null, isSkip: boolean) => {
    const maxSkips = settings.maxTopicSkips ?? defaultRubric.thresholds.max_topic_skips;
    const prevSkips = mockOffered?.skipsUsed ?? 0;
    const nextSkips = isSkip ? prevSkips + 1 : prevSkips;
    if (isSkip && prevSkips >= maxSkips) {
      throw { code: "invalid_input", message: "No topic skips left for this session" };
    }
    const cleanFilter = categoryFilter && categoryFilter !== "all" ? categoryFilter : null;
    const pool = defaultTopics.filter(
      (t) =>
        !mockUsedTopicIds.has(t.id) &&
        (!cleanFilter || t.category === cleanFilter) &&
        (!isSkip || t.id !== mockOffered?.topicId),
    );
    if (pool.length === 0) {
      mockOffered = null;
      return { ...buildMockTopicState(), filteredPoolEmpty: Boolean(cleanFilter) };
    }
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    mockOffered = { topicId: chosen.id, skipsUsed: nextSkips, categoryFilter: cleanFilter };
    return buildMockTopicState();
  },

  listDevices: async (): Promise<DevicesResponse> => ({
    cameras: [
      { name: "Integrated Camera", altName: "@device_pnp_mock_cam_0" },
      { name: "USB Studio Webcam", altName: "@device_pnp_mock_cam_1" },
    ],
    mics: [
      { name: "Microphone Array (Realtek)", altName: "@device_cm_mock_mic_0" },
      { name: "USB Desk Microphone", altName: "@device_cm_mock_mic_1" },
    ],
    micMeterFallback: false,
    cameraFallbackNotice: null,
    micFallbackNotice: null,
  }),

  reprobeEncoder: async () => {
    settings = { ...settings, encoder: "h264_nvenc" };
    return "h264_nvenc";
  },

  getSettings: async () => ({ ...settings }),

  saveSettings: async (patch: SettingsPatch) => {
    settings = { ...settings, ...patch };
    return { ...settings };
  },

  startPreview: async (onFrame) => {
    startFrameLoop(onFrame, false);
  },

  stopPreview: async () => {
    if (previewInterval !== null) {
      window.clearInterval(previewInterval);
      previewInterval = null;
    }
  },

  startMicMeter: async (onLevel: (sample: MicLevelSample) => void) => {
    if (micInterval !== null) {
      window.clearInterval(micInterval);
    }
    let step = 0;
    micInterval = window.setInterval(() => {
      step += 1;
      const wave = 0.5 + 0.5 * Math.sin(step * 0.35);
      const dbfs = -44 + wave * 34;
      const rms = Math.pow(10, dbfs / 20);
      onLevel({ dbfs, rms });
    }, 60);
  },

  stopMicMeter: async () => {
    if (micInterval !== null) {
      window.clearInterval(micInterval);
      micInterval = null;
    }
  },

  startRecording: async (onFrame) => {
    activeMarks = { introMs: null, conclusionMs: null };
    startFrameLoop(onFrame, true);
    window.setTimeout(() => {
      recordingStartedAt = Date.now();
      for (const listener of recStartListeners) {
        listener({ t0Ms: recordingStartedAt });
      }
    }, 280);
  },

  markHotkey: async (kind) => {
    const elapsedMs = recordingStartedAt ? Math.max(0, Date.now() - recordingStartedAt) : 0;
    if (kind === "intro") activeMarks.introMs = elapsedMs;
    else activeMarks.conclusionMs = elapsedMs;
    return elapsedMs;
  },

  stopRecording: async (input: RecordingStopInput, onStage?: (stage: SavingStageEvent) => void) => {
    if (previewInterval !== null) {
      window.clearInterval(previewInterval);
      previewInterval = null;
    }
    const durationMs = recordingStartedAt ? Math.max(1000, Date.now() - recordingStartedAt) : 12000;
    recordingStartedAt = null;
    const stages: SavingStageEvent["stage"][] = [
      "finalising",
      "extracting_audio",
      "building_waveform",
      "done",
    ];
    for (const stage of stages) {
      if (onStage) onStage({ stage });
      await new Promise((r) => globalThis.setTimeout(r, 120));
    }
    const nextNumber = Math.max(0, ...Array.from(sessions.values()).map((s) => s.sessionNumber)) + 1;
    const id = `mock-session-${nextNumber}`;
    const today = new Date().toISOString().slice(0, 10);
    const marksInvalid =
      activeMarks.introMs !== null &&
      activeMarks.conclusionMs !== null &&
      activeMarks.conclusionMs < activeMarks.introMs;
    const parsedPlan = parsePlanLine(input.researchNotes);
    const source = input.topicSource ?? (input.topicId ? "bank" : "custom");
    const skipsUsed = mockOffered?.skipsUsed ?? 0;
    if (source === "bank" && input.topicId) {
      mockUsedTopicIds.add(input.topicId);
    }
    mockOffered = null;
    const detail: SessionDetail = {
      id,
      sessionNumber: nextNumber,
      createdAt: new Date().toISOString(),
      localDate: today,
      topic: input.topic,
      topicCategory: input.customCategory ?? input.topicCategory,
      topicId: source === "custom" ? null : (input.topicId ?? null),
      topicSource: source,
      topicCycle: source === "bank" ? 1 : null,
      topicSkips: skipsUsed,
      repeatOfSessionId: input.repeatOfSessionId ?? null,
      schemeVersion: 1,
      planLine: parsedPlan.planLine,
      stance: parsedPlan.stance,
      plannedTechniques: parsedPlan.plannedTechniques,
      researchSeconds: input.researchSeconds,
      targetSeconds: input.targetSeconds,
      researchNotes: input.researchNotes,
      recordingFile: `sessions/${id}/recording.mp4`,
      recordingAbsPath: "",
      peaks: makePeaks(2000),
      recordingDurationMs: durationMs,
      introMarkMs: activeMarks.introMs,
      conclusionMarkMs: activeMarks.conclusionMs,
      marksInvalid,
      cameraName: settings.cameraName ?? "Integrated Camera",
      micName: settings.micName ?? "Microphone Array (Realtek)",
      encoder: settings.encoder ?? "h264_nvenc",
      status: "processing",
      previousFocus: latestNextFocus(),
      previousFocusItemIds: [],
      focusDone: null,
      focusNote: null,
      nextFocus: null,
      nextFocusItemIds: [],
      transcriptRevealedAt: null,
      reviews: [],
      overallSelfScore: null,
      job: {
        id: nextNumber,
        sessionId: id,
        state: "transcribing",
        errorMessage: null,
        progress: 0.42,
        etaSeconds: 12,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    };
    sessions.set(id, detail);
    const durationS = durationMs / 1000;
    const computed = {
      no_speech_detected: false,
      bands: { pace: 4, um_uh: 2, repeats_false_starts: 2, long_pauses: 4 },
      timekeeper: { duration: durationS >= 270 && durationS <= 315 ? 3 : 0, intro: 0, conclusion: 0, total: durationS >= 270 && durationS <= 315 ? 3 : 0 },
      auto_flags: { rf_c4: Math.floor(durationS) < 240, rf_c5: Math.floor(durationS) > 330 },
    };
    resultsStore.set(id, {
      metrics: {
        speaking_duration_s: durationS,
        start_delay_s: 1.2,
        total_words: 42,
        wpm_overall: 142.0,
        wpm_by_minute: [142.0],
        um_uh_count: 2,
        um_uh_per_min: 3.1,
        candidate_filler_counts: { like: 1, "you know": 1, basically: 1 },
        candidate_total: 3,
        candidate_fillers_per_min: 4.5,
        repeat_count: 2,
        false_start_count: 1,
        repeats_false_starts_per_min: 1.8,
        long_pauses: [{ at_s: 6.7, length_s: 2.5 }],
        long_pause_count: 1,
        longest_pause_s: 2.5,
        longest_pause_at_s: 6.7,
        pauses_over_3s: 0,
        intro_duration_s:
          !marksInvalid && activeMarks.introMs !== null
            ? Math.max(0, activeMarks.introMs / 1000 - 1.2)
            : null,
        conclusion_duration_s:
          !marksInvalid && activeMarks.conclusionMs !== null
            ? Math.max(0, durationS - activeMarks.conclusionMs / 1000)
            : null,
        body_duration_s: durationS,
        overtime_s: input.targetSeconds <= 0 ? 0 : Math.max(0, durationS - input.targetSeconds),
        undertime_s: input.targetSeconds <= 0 ? 0 : Math.max(0, input.targetSeconds - durationS),
        computed,
      },
      computed,
      manualPct: null,
      words: sampleWords,
      segments: sampleSegments,
      asrDevice: "cuda",
      asrModel: settings.asrModel,
      asrDtype: "float16",
      asrSeconds: 8.4,
      audioSeconds: durationS,
      cpuFallbackNotice: false,
    });

    globalThis.setTimeout(() => {
      const current = sessions.get(id);
      if (!current) return;
      current.status = current.focusDone ? "reviewed" : "processed";
      if (current.job) {
        current.job.state = "done";
        current.job.progress = 1;
        current.job.etaSeconds = 0;
      }
      for (const listener of jobListeners) {
        listener({ sessionId: id, state: "done", progress: 1, etaSeconds: 0 });
      }
    }, 2500);

    return id;
  },

  listSessions: async (): Promise<SessionSummaryRow[]> =>
    getSortedSessions().map((s) => {
      const res = resultsStore.get(s.id);
      const revealed = Boolean(s.transcriptRevealedAt);
      return {
        id: s.id,
        sessionNumber: s.sessionNumber,
        createdAt: s.createdAt,
        localDate: s.localDate,
        topic: s.topic,
        topicCategory: s.topicCategory,
        topicId: s.topicId,
        topicSource: s.topicSource,
        schemeVersion: s.schemeVersion,
        recordingDurationMs: s.recordingDurationMs,
        status: s.status,
        overallSelfScore: s.overallSelfScore,
        umUhPerMin: revealed && res ? res.metrics.um_uh_per_min : null,
        wpmOverall: revealed && res ? res.metrics.wpm_overall : null,
        timekeeperTotal: revealed && s.schemeVersion >= 1 ? 5 : null,
        nextFocus: s.nextFocus,
      };
    }),

  getSession: async (id: string) => {
    const found = sessions.get(id);
    if (!found) {
      throw { code: "not_found", message: `Session ${id} not found` };
    }
    return structuredClone(found);
  },

  saveReview: async (
    id: string,
    pass: PassId,
    ratings: Ratings,
    redFlags: string[],
    notesByPillar: Record<string, string>,
  ) => {
    const session = sessions.get(id);
    if (!session) throw { code: "not_found", message: "Session not found" };
    if (session.transcriptRevealedAt) {
      throw { code: "locked", message: "Passes are locked after results are revealed" };
    }
    const order: PassId[] = ["audio", "video", "both"];
    const idx = order.indexOf(pass);
    const completed = session.reviews.map((r) => r.pass);
    for (let i = 0; i < idx; i += 1) {
      if (!completed.includes(order[i])) {
        throw { code: "invalid_order", message: "Complete earlier passes first" };
      }
    }
    const ids = itemIdsForPass(pass);
    const missing = ids.filter((itemId) => ratings[itemId] === undefined);
    if (missing.length > 0) {
      throw { code: "incomplete", message: `Unrated items: ${missing.join(", ")}` };
    }
    const score = selfScore(ratings, ids);
    const nextRecord = {
      pass,
      ratings: { ...ratings },
      redFlags: [...redFlags],
      notes: "",
      notesByPillar: { ...notesByPillar },
      selfScore: score,
      schemeVersion: 1,
      completedAt: new Date().toISOString(),
    };
    const existingIdx = session.reviews.findIndex((r) => r.pass === pass);
    if (existingIdx >= 0) session.reviews[existingIdx] = nextRecord;
    else session.reviews.push(nextRecord);
    if (pass === "both") {
      session.transcriptRevealedAt = new Date().toISOString();
      session.overallSelfScore = selfScore(
        mergeRatings(session.reviews.map((r) => r.ratings)),
        allItemIds(),
      );
    }
    return structuredClone(session);
  },

  saveFocusCheck: async (id: string, done: FocusDone, note: string) => {
    const session = sessions.get(id);
    if (!session) throw { code: "not_found", message: "Session not found" };
    if (session.reviews.length < 3) {
      throw { code: "invalid_order", message: "Complete all passes before focus check" };
    }
    session.focusDone = done;
    session.focusNote = note;
    if (session.job?.state === "done") {
      session.status = "reviewed";
    }
    return structuredClone(session);
  },

  getResults: async (id: string) => {
    const session = sessions.get(id);
    if (!session) throw { code: "not_found", message: "Session not found" };
    if (!session.transcriptRevealedAt) {
      throw { code: "locked", message: "Complete Pass 3 to reveal results" };
    }
    const res = resultsStore.get(id);
    if (!res) throw { code: "not_ready", message: "Transcription not finished yet" };
    return structuredClone(res);
  },

  setNextFocus: async (id: string, text: string, itemIds: string[]) => {
    const session = sessions.get(id);
    if (!session) throw { code: "not_found", message: "Session not found" };
    session.nextFocus = text.trim();
    session.nextFocusItemIds = [...itemIds];
    return structuredClone(session);
  },

  retryProcessing: async (id: string) => {
    const session = sessions.get(id);
    if (!session || !session.job) return;
    session.job.state = "done";
    session.job.errorMessage = null;
    session.status = session.focusDone ? "reviewed" : "processed";
    for (const listener of jobListeners) {
      listener({ sessionId: id, state: "done", progress: 1, etaSeconds: 0 });
    }
  },

  buildReport: async (id: string) => {
    const session = sessions.get(id);
    const res = resultsStore.get(id);
    if (!session || !res) return "";
    const duration = formatClock(Math.round(res.metrics.speaking_duration_s));
    return `# Green Room Session Report — ${session.localDate} — Session #${session.sessionNumber}\n\n## Setup\n- Mode: Solo speech\n- Topic: ${session.topic} (${session.topicCategory})\n- Research: 3:00 | Target: 5:00 | Actual speaking: ${duration}\n`;
  },

  saveReportAs: async (id: string) => {
    const session = sessions.get(id);
    if (session) session.status = "exported";
    const num = String(session?.sessionNumber ?? 1).padStart(3, "0");
    const date = session?.localDate ?? "2026-12-07";
    const slug = session?.topicId ?? "custom";
    return `C:\\Users\\Demo\\Documents\\S${num}_${date}_${slug}_report.md`;
  },

  saveEvaluatorPack: async (id: string): Promise<PackExportResult | null> => {
    const session = sessions.get(id);
    if (!session) throw { code: "not_found", message: "Session not found" };
    if (session.schemeVersion === 0) {
      throw {
        code: "invalid_input",
        message: "Made with the old checklist. Not compatible with Marking Scheme v1.",
      };
    }
    session.status = "exported";
    const num = String(session.sessionNumber).padStart(3, "0");
    const slug = session.topicId ?? "custom";
    const prefix = `S${num}_${session.localDate}_${slug}`;
    const folder = settings.lastPackFolder ?? "C:\\Users\\Demo\\Documents\\GreenRoomPacks";
    settings = { ...settings, lastPackFolder: folder };
    return {
      folder,
      reportPath: `${folder}\\${prefix}_report.md`,
      audioPath: `${folder}\\${prefix}_audio.mp3`,
      schemePath: settings.includeSchemeInPack ? `${folder}\\MARKING_SCHEME.md` : null,
      audioFormat: "mp3",
    };
  },

  copyReport: async (id: string) => {
    const text = await mockApi.buildReport(id);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(text).catch(() => undefined);
    }
    const session = sessions.get(id);
    if (session) session.status = "exported";
  },

  getProgress: async (): Promise<ProgressData> => {
    const asc = getSortedSessions().reverse();
    const topicState = buildMockTopicState();
    const focusInfo = latestNextFocusWithItems();
    const points = asc
      .filter((s) => s.transcriptRevealedAt && resultsStore.has(s.id))
      .map((s) => {
        const res = resultsStore.get(s.id)!;
        const isV3 = s.schemeVersion >= 1;
        return {
          sessionNumber: s.sessionNumber,
          localDate: s.localDate,
          schemeVersion: s.schemeVersion,
          umUhPerMin: res.metrics.um_uh_per_min,
          candidateFillersPerMin: res.metrics.candidate_fillers_per_min,
          repeatsFalseStartsPerMin: res.metrics.repeats_false_starts_per_min,
          wpmOverall: res.metrics.wpm_overall,
          longPauseCount: res.metrics.long_pause_count,
          selfScore: s.overallSelfScore,
          queenPct: isV3 ? (s.sessionNumber === 2 ? 68.8 : 78.1) : null,
          princePct: isV3 ? (s.sessionNumber === 2 ? 62.5 : 71.9) : null,
          princessPct: isV3 ? (s.sessionNumber === 2 ? 75.0 : 85.0) : null,
          timekeeperTotal: isV3 ? (s.sessionNumber === 2 ? 4 : 5) : null,
        };
      });
    return {
      streakDays: 4,
      sessionsThisWeek: asc.length,
      latestFocus: focusInfo.text,
      latestFocusItemIds: focusInfo.itemIds,
      topicCycle: topicState.cycle,
      topicsDone: topicState.done,
      topicsTotal: topicState.total,
      perCategory: topicState.perCategory,
      points,
    };
  },

  waitForGoogleCode: async () => {
    throw new Error("Sign-in is off while the app shows sample data.");
  },
  syncExport: async () => [],
  syncImport: async () => {},

  deleteSession: async (id: string) => {
    const existing = sessions.get(id);
    if (existing?.topicSource === "bank" && existing.topicId) {
      mockUsedTopicIds.delete(existing.topicId);
    }
    sessions.delete(id);
    resultsStore.delete(id);
  },

  deleteLegacySessions: async () => {
    let count = 0;
    for (const [id, session] of Array.from(sessions.entries())) {
      if (session.schemeVersion === 0) {
        sessions.delete(id);
        resultsStore.delete(id);
        count += 1;
      }
    }
    return count;
  },

  asrStatus: async (): Promise<AsrStatus> => ({
    envReady: true,
    modelReady: true,
    workerRunning: true,
    modelLoaded: true,
    device: "cuda",
    gpuName: "NVIDIA GeForce RTX 2050",
    driverVersion: "617.14",
    model: settings.asrModel,
    lastError: null,
  }),

  asrSetup: async (onEvent: (event: AsrSetupEvent) => void) => {
    const steps: AsrSetupEvent[] = [
      {
        step: "driver",
        status: "done",
        progress: 1,
        message: "NVIDIA GeForce RTX 2050 (driver 617.14)",
      },
      {
        step: "env",
        status: "running",
        progress: 0.45,
        message: "Installing Python 3.11 and CUDA packages",
        sizeLabel: "~2.8 GB",
      },
      {
        step: "env",
        status: "done",
        progress: 1,
        message: "Python environment ready",
        sizeLabel: "~2.8 GB",
      },
      {
        step: "model",
        status: "running",
        progress: 0.6,
        message: "Downloading CrisperWhisper 2.0 turbo",
        sizeLabel: "~1.6 GB",
      },
      {
        step: "model",
        status: "done",
        progress: 1,
        message: "CrisperWhisper 2.0 turbo downloaded",
        sizeLabel: "~1.6 GB",
      },
      {
        step: "selftest",
        status: "done",
        progress: 1,
        message: "Self-test passed on cuda in 1.4 s",
      },
      { step: "done", status: "done", progress: 1, message: "Setup complete" },
    ];
    for (const step of steps) {
      onEvent(step);
      await new Promise((r) => window.setTimeout(r, 180));
    }
    settings = { ...settings, setupCompleted: true, setupSkipped: false };
  },

  asrSelfTest: async (): Promise<AsrSelfTestResult> => ({
    passed: true,
    device: "cuda",
    model: settings.asrModel,
    dtype: "float16",
    seconds: 1.4,
    words: [
      { word: "Testing", start: 0.2, end: 0.6 },
      { word: "[UM]", start: 0.7, end: 0.95 },
      { word: "the", start: 1.0, end: 1.15 },
      { word: "the", start: 1.2, end: 1.38 },
      { word: "microphone", start: 1.42, end: 2.1 },
    ],
    transcriptText: "Testing [UM] the the microphone",
  }),

  openDataFolder: async () => undefined,
  openConfigFolder: async () => undefined,
  openSessionFolder: async () => undefined,
  openPackFolder: async () => undefined,
  openWindowsPrivacySettings: async () => undefined,
  resolveMediaUrl: () => "",

  onMigrationProgress: async (handler) => {
    migrationListeners.add(handler);
    return () => {
      migrationListeners.delete(handler);
    };
  },

  onJobUpdate: async (handler) => {
    jobListeners.add(handler);
    return () => {
      jobListeners.delete(handler);
    };
  },

  onRecordingStarted: async (handler) => {
    recStartListeners.add(handler);
    return () => {
      recStartListeners.delete(handler);
    };
  },

  onRecordingStopped: async (handler) => {
    recStopListeners.add(handler);
    return () => {
      recStopListeners.delete(handler);
    };
  },

  onAsrStatus: async (handler) => {
    asrListeners.add(handler);
    return () => {
      asrListeners.delete(handler);
    };
  },
};
