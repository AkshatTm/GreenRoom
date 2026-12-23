import markingScheme from "../../docs/MARKING_SCHEME.md?raw";
import { version } from "../../package.json";
import {
  allItemIds,
  defaultChecklists,
  defaultRubric,
  defaultThresholds,
  defaultTopics,
  itemIdsForPass,
  passDefinition,
  passOrder,
  topicCategoryOrder,
  type PillarId,
  type TopicEntry,
} from "@/lib/config";
import { areMarksValid } from "@/lib/marks";
import {
  findUnrated,
  isValidRating,
  manualPillarPct,
  mergeRatings,
  pickRatingsFor,
  selfScore,
} from "@/lib/scoring";
import { isValidCategory, parsePlanLine } from "@/lib/topics";
import * as capture from "./web/capture";
import { appError, request, transaction, type StoreName } from "./web/db";
import { renderReport, TRANSCRIPT_NOTICE } from "./web/report";
import type {
  AppSettings,
  GreenRoomApi,
  SessionDetail,
  SessionStatus,
  SyncSession,
  TopicState,
} from "./types";

type StoredSession = Omit<SessionDetail, "recordingAbsPath" | "overallSelfScore" | "job">;
type Offered = { topicId: string; skipsUsed: number; categoryFilter: string | null };
type Stores = Parameters<Parameters<typeof transaction>[2]>[0];

const defaultSettings: AppSettings = {
  cameraName: null,
  micName: null,
  resolution: "720p",
  fps: 30,
  encoder: null,
  asrModel: "turbo",
  asrDevice: "cpu",
  setupCompleted: true,
  setupSkipped: false,
  maxTopicSkips: null,
  includeSchemeInPack: false,
  framingGuideDefault: true,
  lastPackFolder: null,
  configUpgradeNotice: null,
};

const DESKTOP_ONLY = "Transcription runs only in the Green Room desktop app.";
const noop = async () => {};
const noListener = async () => noop;

const readSettings = async (store: Stores): Promise<AppSettings> => ({
  ...defaultSettings,
  ...((await request(store("kv").get("settings"))) as Partial<AppSettings> | undefined),
});
const getSettings = () => transaction(["kv"], "readonly", readSettings);

async function readSessions(store: Stores): Promise<StoredSession[]> {
  const all = (await request(store("sessions").getAll())) as StoredSession[];
  return all.sort((a, b) => b.sessionNumber - a.sessionNumber);
}
const loadSessions = () => transaction(["sessions"], "readonly", readSessions);

async function readSession(store: Stores, id: string): Promise<StoredSession> {
  const found = (await request(store("sessions").get(id))) as StoredSession | undefined;
  if (!found) throw appError("not_found", "That session no longer exists.");
  return found;
}

function updateSession(id: string, change: (s: StoredSession) => Partial<StoredSession>) {
  return transaction(["sessions"], "readwrite", async (store) => {
    const session = await readSession(store, id);
    await request(store("sessions").put({ ...session, ...change(session) }));
  });
}

const overallScore = (s: StoredSession) =>
  s.reviews.length < passOrder.length
    ? null
    : selfScore(mergeRatings(s.reviews.map((r) => r.ratings)), allItemIds());

function pillarPct(s: StoredSession, pillar: PillarId): number | null {
  if (s.reviews.length < passOrder.length) return null;
  return manualPillarPct(mergeRatings(s.reviews.map((r) => r.ratings)), defaultChecklists, pillar);
}

const latestFocus = (sessions: StoredSession[]) => sessions.find((s) => s.nextFocus?.trim());

function bankUsage(sessions: StoredSession[]) {
  const bank = sessions.filter((s) => s.topicSource === "bank");
  let cycle = Math.max(1, ...bank.map((s) => s.topicCycle ?? 1));
  let used = new Set(
    bank
      .filter((s) => s.topicCycle === cycle)
      .map((s) => s.topicId)
      .filter((id) => defaultTopics.some((t) => t.id === id)),
  );
  if (used.size >= defaultTopics.length) {
    cycle += 1;
    used = new Set();
  }
  const perCategory = topicCategoryOrder.map((category) => {
    const own = defaultTopics.filter((t) => t.category === category);
    return { category, done: own.filter((t) => used.has(t.id)).length, total: own.length };
  });
  return { cycle, used, done: used.size, total: defaultTopics.length, perCategory };
}

function pick(pool: TopicEntry[]): TopicEntry | undefined {
  return pool[Math.floor(Math.random() * pool.length)];
}

const DEVICE_FIELDS = [
  "sessionNumber",
  "recordingFile",
  "peaks",
  "cameraName",
  "micName",
  "encoder",
] as const;

function toSyncSession(stored: StoredSession): SyncSession {
  return Object.fromEntries(
    Object.entries(stored).filter(([key]) => !(DEVICE_FIELDS as readonly string[]).includes(key)),
  ) as SyncSession;
}

function topicState(draw: { filter: string | null; isSkip: boolean } | null): Promise<TopicState> {
  return transaction(["sessions", "kv"], "readwrite", async (store) => {
    const settings = await readSettings(store);
    const maxSkips = settings.maxTopicSkips ?? defaultThresholds.max_topic_skips;
    const saved = (await request(store("kv").get("offered"))) as Offered | undefined;
    const { cycle, used, done, total, perCategory } = bankUsage(await readSessions(store));
    const eligible = (filter: string | null, exclude?: string) =>
      defaultTopics.filter(
        (t) => !used.has(t.id) && (!filter || t.category === filter) && t.id !== exclude,
      );

    let filter = saved?.categoryFilter ?? null;
    let skipsUsed = saved?.skipsUsed ?? 0;
    let topic: TopicEntry | undefined;
    if (draw) {
      filter = draw.filter && draw.filter !== "all" ? draw.filter : null;
      if (filter && !isValidCategory(filter)) {
        throw appError("invalid_input", `Unknown topic category: ${filter}`);
      }
      if (draw.isSkip) {
        if (skipsUsed >= maxSkips) {
          throw appError("invalid_input", "No topic skips left for this session");
        }
        skipsUsed += 1;
      }
      const fresh = eligible(filter, draw.isSkip ? saved?.topicId : undefined);
      topic = pick(fresh) ?? pick(eligible(filter));
    } else {
      topic = eligible(filter).find((t) => t.id === saved?.topicId) ?? pick(eligible(filter));
    }
    if (topic) {
      const offer: Offered = { topicId: topic.id, skipsUsed, categoryFilter: filter };
      await request(store("kv").put(offer, "offered"));
    }
    return {
      cycle,
      done,
      total,
      perCategory,
      offered: topic
        ? { topic, skipsUsed, skipsLeft: Math.max(0, maxSkips - skipsUsed), categoryFilter: filter }
        : null,
      filteredPoolEmpty: !topic && filter !== null,
    };
  });
}

let media: { id: string; url: string } | null = null;

function releaseMedia() {
  if (media) URL.revokeObjectURL(media.url);
  media = null;
}

async function getSession(id: string): Promise<SessionDetail> {
  const { session, blob } = await transaction(
    ["sessions", "recordings"],
    "readonly",
    async (store) => ({
      session: await readSession(store, id),
      blob: (await request(store("recordings").get(id))) as Blob | undefined,
    }),
  );
  if (media?.id !== id) {
    releaseMedia();
    if (blob) media = { id, url: URL.createObjectURL(blob) };
  }
  return {
    ...session,
    recordingAbsPath: media?.id === id ? media.url : "",
    overallSelfScore: overallScore(session),
    job: null,
  };
}

async function buildReport(id: string): Promise<string> {
  const session = await getSession(id);
  const sessions = await loadSessions();
  return renderReport({
    session,
    repeatOfSessionNumber:
      sessions.find((s) => s.id === session.repeatOfSessionId)?.sessionNumber ?? null,
    topicBank: bankUsage(sessions),
    trend: sessions
      .filter((s) => s.sessionNumber <= session.sessionNumber && overallScore(s) !== null)
      .slice(0, 7)
      .reverse()
      .map((s) => ({
        queen: pillarPct(s, "queen"),
        prince: pillarPct(s, "prince"),
        princess: pillarPct(s, "princess"),
      })),
    appVersion: version,
  });
}

const markExported = (id: string) => updateSession(id, () => ({ status: "exported" }));

const extension = (mimeType: string) => (mimeType.includes("mp4") ? "mp4" : "webm");

const filePrefix = (s: StoredSession) =>
  `S${String(s.sessionNumber).padStart(3, "0")}_${s.localDate}_${s.topicId ?? "custom"}`;

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const markdown = (report: string) => new Blob([report], { type: "text/markdown" });

function localDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function daysAgo(days: number): string {
  const now = new Date();
  return localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
}

export const webApi: GreenRoomApi = {
  appInfo: async () => {
    const settings = await getSettings();
    return {
      version,
      dataDir: "Saved in this browser only. Clearing site data deletes it.",
      configDir: "",
      encoder: "browser",
      setupCompleted: true,
      setupSkipped: settings.setupSkipped,
      gpuName: null,
      driverVersion: null,
      configFallbackNotices: [],
    };
  },
  getMigrationStatus: async () => ({
    state: "idle",
    copiedBytes: 0,
    totalBytes: 0,
    currentFile: "",
    migratedSessions: 0,
    error: null,
  }),
  getRubric: async () => structuredClone(defaultRubric),
  getTopicState: () => topicState(null),
  drawTopic: (filter, isSkip) => topicState({ filter, isSkip }),

  listDevices: async () => capture.listDevices(await getSettings()),
  reprobeEncoder: async () => "browser",
  getSettings,
  saveSettings: (patch) =>
    transaction(["kv"], "readwrite", async (store) => {
      const next = { ...(await readSettings(store)), ...patch };
      await request(store("kv").put(next, "settings"));
      return next;
    }),

  startPreview: (onFrame) => capture.startPreview(getSettings, onFrame),
  stopPreview: async () => capture.stopPreview(),
  startMicMeter: (onLevel) => capture.startMicMeter(getSettings, onLevel),
  stopMicMeter: async () => capture.stopMicMeter(),
  startRecording: (onFrame, maxSeconds) => capture.startRecording(getSettings, onFrame, maxSeconds),
  markHotkey: async (kind) => capture.markHotkey(kind),

  stopRecording: async (input, onStage) => {
    const take = capture.currentTake();
    const nothing = () => appError("capture", "Nothing was recorded. Start the take again.");
    if (!take) {
      capture.cancelPendingRecording();
      throw nothing();
    }
    const source = input.topicSource ?? (input.topicId ? "bank" : "custom");
    const category =
      source === "custom" ? (input.customCategory ?? input.topicCategory) : input.topicCategory;
    if (source === "custom" && !isValidCategory(category)) {
      throw appError("invalid_input", "Custom topic requires one of the 10 valid categories");
    }

    onStage?.({ stage: "finalising" });
    take.end("user");
    await take.done;
    if (take.chunks.length === 0 || take.startedAt === null) {
      capture.clearTake(take);
      throw nothing();
    }
    const blob = new Blob(take.chunks, { type: take.mimeType });
    const durationMs = Math.max(1, take.endedAt! - take.startedAt);

    onStage?.({ stage: "extracting_audio" });
    let peaks: Array<[number, number]> = [];
    try {
      const audio = await capture.decodeAudio(blob);
      onStage?.({ stage: "building_waveform" });
      peaks = capture.buildPeaks(audio);
    } catch {
      onStage?.({ stage: "building_waveform" });
    }
    const plan = parsePlanLine(input.researchNotes);
    const id = crypto.randomUUID();
    const stores: StoreName[] = ["sessions", "recordings", "kv"];
    await transaction(stores, "readwrite", async (store) => {
      const sessions = await readSessions(store);
      const focus = latestFocus(sessions);
      const offered = (await request(store("kv").get("offered"))) as Offered | undefined;
      const session: StoredSession = {
        id,
        sessionNumber: (sessions[0]?.sessionNumber ?? 0) + 1,
        createdAt: new Date().toISOString(),
        localDate: localDate(new Date()),
        topic: input.topic.trim() || "Untitled topic",
        topicCategory: category,
        topicId: source === "custom" ? null : (input.topicId ?? null),
        topicSource: source,
        topicCycle: source === "bank" ? bankUsage(sessions).cycle : null,
        topicSkips: offered?.skipsUsed ?? 0,
        repeatOfSessionId: input.repeatOfSessionId ?? null,
        schemeVersion: defaultChecklists.scheme_version,
        planLine: plan.planLine,
        stance: plan.stance,
        plannedTechniques: plan.plannedTechniques,
        researchSeconds: input.researchSeconds,
        targetSeconds: input.targetSeconds,
        researchNotes: input.researchNotes,
        recordingFile: `recording.${extension(take.mimeType)}`,
        peaks,
        recordingDurationMs: durationMs,
        introMarkMs: take.introMarkMs,
        conclusionMarkMs: take.conclusionMarkMs,
        marksInvalid: !areMarksValid({
          introMs: take.introMarkMs,
          conclusionMs: take.conclusionMarkMs,
        }),
        cameraName: take.cameraName,
        micName: take.micName,
        encoder: take.mimeType,
        status: "processed",
        previousFocus: focus?.nextFocus?.trim() ?? null,
        previousFocusItemIds: focus?.nextFocusItemIds ?? [],
        focusDone: null,
        focusNote: null,
        nextFocus: null,
        nextFocusItemIds: [],
        transcriptRevealedAt: null,
        reviews: [],
      };
      await request(store("sessions").put(session));
      await request(store("recordings").put(blob, id));
      await request(store("kv").delete("offered"));
    });
    capture.clearTake(take);
    void navigator.storage?.persist?.().catch(() => {});
    onStage?.({ stage: "done" });
    return id;
  },

  listSessions: async () =>
    (await loadSessions()).map((s) => ({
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
      overallSelfScore: overallScore(s),
      umUhPerMin: null,
      wpmOverall: null,
      timekeeperTotal: null,
      nextFocus: s.nextFocus,
    })),
  getSession,

  saveReview: async (id, pass, ratings, redFlags, notes) => {
    await updateSession(id, (session) => {
      if (session.transcriptRevealedAt) {
        throw appError("locked", "Passes are locked after results are revealed");
      }
      const earlier = passOrder.slice(0, passOrder.indexOf(pass));
      if (earlier.some((p) => !session.reviews.some((r) => r.pass === p))) {
        throw appError("invalid_input", "Complete earlier passes before saving this pass");
      }
      const ids = itemIdsForPass(pass);
      const missing = findUnrated(ids, ratings);
      if (missing.length) throw appError("invalid_input", `Unrated items: ${missing.join(", ")}`);
      if (!Object.entries(ratings).every(([k, v]) => ids.includes(k) && isValidRating(v))) {
        throw appError("invalid_input", "Ratings must be 0, 1 or 2 for this pass's items");
      }
      const definition = passDefinition(pass);
      const manual = definition.red_flags.filter((f) => f.auto === null).map((f) => f.id);
      if (redFlags.some((f) => !manual.includes(f))) {
        throw appError("invalid_input", "Unknown or automatic red flag");
      }
      const cleaned = pickRatingsFor(ids, ratings);
      const completedAt = new Date().toISOString();
      const review = {
        pass,
        ratings: cleaned,
        redFlags: [...new Set(redFlags)].sort(),
        notes: "",
        notesByPillar: Object.fromEntries(
          Object.entries(notes)
            .map(([k, v]) => [k, v.trim()])
            .filter(([k, v]) => v && definition.notes.includes(k)),
        ),
        selfScore: selfScore(cleaned, ids),
        schemeVersion: defaultChecklists.scheme_version,
        completedAt,
      };
      return {
        reviews: [...session.reviews.filter((r) => r.pass !== pass), review],
        transcriptRevealedAt: pass === "both" ? completedAt : null,
      };
    });
    return getSession(id);
  },

  saveFocusCheck: async (id, done, note) => {
    await updateSession(id, (session) => {
      if (session.reviews.length < passOrder.length) {
        throw appError("invalid_input", "Complete all passes before saving focus check");
      }
      const status: SessionStatus = session.status === "processed" ? "reviewed" : session.status;
      return { focusDone: done, focusNote: note, status };
    });
    return getSession(id);
  },

  getResults: async (id) => {
    const session = await transaction(["sessions"], "readonly", (store) => readSession(store, id));
    if (!session.transcriptRevealedAt) {
      throw appError("locked", "Complete Pass 3 to reveal results");
    }
    throw appError("desktop_only", TRANSCRIPT_NOTICE);
  },

  setNextFocus: async (id, text, itemIds) => {
    const ids = [...new Set(itemIds)];
    if (ids.length > 3 || ids.some((i) => !allItemIds().includes(i))) {
      throw appError("invalid_input", "Choose at most 3 checklist items for tomorrow's focus");
    }
    await updateSession(id, () => ({ nextFocus: text.trim(), nextFocusItemIds: ids }));
    return getSession(id);
  },

  retryProcessing: async () => {
    throw appError("desktop_only", DESKTOP_ONLY);
  },
  buildReport,
  saveReportAs: async (id) => {
    const report = await buildReport(id);
    const name = `${filePrefix(await getSession(id))}_report.md`;
    download(name, markdown(report));
    await markExported(id);
    return name;
  },
  saveEvaluatorPack: async (id) => {
    const report = await buildReport(id);
    const session = await getSession(id);
    const blob = await transaction(
      ["recordings"],
      "readonly",
      async (store) => (await request(store("recordings").get(id))) as Blob | undefined,
    );
    if (!blob) throw appError("not_found", "The recording for this session is missing.");
    const prefix = filePrefix(session);
    const format = extension(blob.type);
    const reportPath = `${prefix}_report.md`;
    const audioPath = `${prefix}_recording.${format}`;
    const schemePath = (await getSettings()).includeSchemeInPack ? "MARKING_SCHEME.md" : null;
    download(reportPath, markdown(report));
    download(audioPath, blob);
    if (schemePath) download(schemePath, markdown(markingScheme));
    await markExported(id);
    return { folder: "Downloads", reportPath, audioPath, schemePath, audioFormat: format };
  },
  copyReport: async (id) => {
    const report = buildReport(id);
    try {
      if (typeof ClipboardItem !== "undefined") {
        const blob = report.then((md) => new Blob([md], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      } else {
        await navigator.clipboard.writeText(await report);
      }
    } catch {
      await report;
      throw appError("clipboard", "The browser would not copy. Use Save .md instead.");
    }
    await markExported(id);
  },

  getProgress: async () => {
    const sessions = await loadSessions();
    const dates = new Set(sessions.map((s) => s.localDate));
    let back = dates.has(daysAgo(0)) ? 0 : 1;
    let streakDays = 0;
    while (dates.has(daysAgo(back))) {
      streakDays += 1;
      back += 1;
    }
    const sinceMonday = (new Date().getDay() + 6) % 7;
    const weekStart = daysAgo(sinceMonday);
    const focus = latestFocus(sessions);
    const usage = bankUsage(sessions);
    return {
      streakDays,
      sessionsThisWeek: sessions.filter(
        (s) => s.localDate >= weekStart && s.localDate <= daysAgo(0),
      ).length,
      latestFocus: focus?.nextFocus?.trim() ?? null,
      latestFocusItemIds: focus?.nextFocusItemIds ?? [],
      topicCycle: usage.cycle,
      topicsDone: usage.done,
      topicsTotal: usage.total,
      perCategory: usage.perCategory,
      points: sessions
        .filter((s) => overallScore(s) !== null)
        .reverse()
        .map((s) => ({
          sessionNumber: s.sessionNumber,
          localDate: s.localDate,
          schemeVersion: s.schemeVersion,
          umUhPerMin: null,
          candidateFillersPerMin: null,
          repeatsFalseStartsPerMin: null,
          wpmOverall: null,
          longPauseCount: null,
          selfScore: overallScore(s),
          queenPct: pillarPct(s, "queen"),
          princePct: pillarPct(s, "prince"),
          princessPct: pillarPct(s, "princess"),
          timekeeperTotal: null,
        })),
    };
  },

  waitForGoogleCode: async () => {
    throw new Error("The browser signs in by redirect.");
  },
  syncExport: async () =>
    (await loadSessions())
      .filter((s) => s.schemeVersion >= 1)
      .map(toSyncSession),
  syncImport: (incoming) =>
    transaction(["sessions"], "readwrite", async (store) => {
      const sessions = await readSessions(store);
      const existing = sessions.find((s) => s.id === incoming.id);
      await request(
        store("sessions").put({
          recordingFile: "",
          peaks: [],
          cameraName: "",
          micName: "",
          encoder: "",
          sessionNumber: (sessions[0]?.sessionNumber ?? 0) + 1,
          ...existing,
          ...incoming,
        }),
      );
    }),
  deleteSession: async (id) => {
    await transaction(["sessions", "recordings"], "readwrite", async (store) => {
      await readSession(store, id);
      await request(store("sessions").delete(id));
      await request(store("recordings").delete(id));
    });
    if (media?.id === id) releaseMedia();
  },
  deleteLegacySessions: async () => 0,

  asrStatus: async () => ({
    envReady: false,
    modelReady: false,
    workerRunning: false,
    modelLoaded: false,
    device: null,
    gpuName: null,
    driverVersion: null,
    model: null,
    lastError: null,
  }),
  asrSetup: async () => {
    throw appError("desktop_only", DESKTOP_ONLY);
  },
  asrSelfTest: async () => {
    throw appError("desktop_only", DESKTOP_ONLY);
  },
  openDataFolder: noop,
  openConfigFolder: noop,
  openSessionFolder: noop,
  openPackFolder: noop,
  openWindowsPrivacySettings: noop,
  resolveMediaUrl: (url) => url,

  onMigrationProgress: noListener,
  onJobUpdate: noListener,
  onRecordingStarted: async (handler) => {
    capture.startedListeners.add(handler);
    return () => capture.startedListeners.delete(handler);
  },
  onRecordingStopped: async (handler) => {
    capture.stoppedListeners.add(handler);
    return () => capture.stoppedListeners.delete(handler);
  },
  onAsrStatus: noListener,
};
