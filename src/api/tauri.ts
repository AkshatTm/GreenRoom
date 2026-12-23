import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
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
  SyncSession,
} from "./types";
import type { PassId, RubricBundle } from "@/lib/config";
import type { Ratings } from "@/lib/scoring";

function toUint8Array(payload: ArrayBuffer | Uint8Array | number[]): Uint8Array {
  if (payload instanceof Uint8Array) return payload;
  if (payload instanceof ArrayBuffer) return new Uint8Array(payload);
  return new Uint8Array(payload);
}

export const tauriApi: GreenRoomApi = {
  appInfo: () => invoke<AppInfo>("app_info"),
  getMigrationStatus: () => invoke<MigrationStatus>("get_migration_status"),
  getRubric: () => invoke<RubricBundle>("get_rubric"),
  getTopicState: () => invoke<TopicState>("get_topic_state"),
  drawTopic: (categoryFilter: string | null, isSkip: boolean) =>
    invoke<TopicState>("draw_topic", { categoryFilter, isSkip }),
  listDevices: () => invoke<DevicesResponse>("list_devices"),
  reprobeEncoder: () => invoke<string>("reprobe_encoder"),
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (patch: SettingsPatch) => invoke<AppSettings>("save_settings", { patch }),

  startPreview: (onFrame) => {
    const channel = new Channel<ArrayBuffer | Uint8Array | number[]>();
    channel.onmessage = (payload) => {
      onFrame(toUint8Array(payload));
    };
    return invoke<void>("start_preview", { onFrame: channel });
  },

  stopPreview: () => invoke<void>("stop_preview"),

  startMicMeter: (onLevel) => {
    const channel = new Channel<MicLevelSample>();
    channel.onmessage = onLevel;
    return invoke<void>("start_mic_meter", { onLevel: channel });
  },

  stopMicMeter: () => invoke<void>("stop_mic_meter"),

  startRecording: (onFrame, maxRecordingSeconds) => {
    const channel = new Channel<ArrayBuffer | Uint8Array | number[]>();
    channel.onmessage = (payload) => {
      onFrame(toUint8Array(payload));
    };
    return invoke<void>("start_recording", {
      onFrame: channel,
      ...(maxRecordingSeconds !== undefined ? { maxRecordingSeconds } : {}),
    });
  },

  markHotkey: (kind) => invoke<number>("mark_hotkey", { kind }),

  stopRecording: (input: RecordingStopInput, onStage) => {
    const channel = new Channel<SavingStageEvent>();
    channel.onmessage = (event) => {
      if (onStage) onStage(event);
    };
    return invoke<string>("stop_recording", { input, onStage: channel });
  },

  listSessions: () => invoke<SessionSummaryRow[]>("list_sessions"),
  getSession: (id: string) => invoke<SessionDetail>("get_session", { id }),

  saveReview: (
    id: string,
    pass: PassId,
    ratings: Ratings,
    redFlags: string[],
    notes: Record<string, string>,
  ) => invoke<SessionDetail>("save_review", { id, pass, ratings, redFlags, notes }),

  saveFocusCheck: (id: string, done: FocusDone, note: string) =>
    invoke<SessionDetail>("save_focus_check", { id, done, note }),

  getResults: (id: string) => invoke<SessionResults>("get_results", { id }),
  setNextFocus: (id: string, text: string, itemIds: string[]) =>
    invoke<SessionDetail>("set_next_focus", { id, text, itemIds }),

  retryProcessing: (id: string) => invoke<void>("retry_processing", { id }),
  buildReport: (id: string) => invoke<string>("build_report", { id }),
  saveReportAs: (id: string) => invoke<string | null>("save_report_as", { id }),
  saveEvaluatorPack: (id: string) =>
    invoke<PackExportResult | null>("save_evaluator_pack", { id }),
  copyReport: (id: string) => invoke<void>("copy_report", { id }),
  getProgress: () => invoke<ProgressData>("get_progress"),
  waitForGoogleCode: (url) => invoke<string>("google_sign_in", { url }),
  syncExport: () => invoke<SyncSession[]>("sync_export"),
  syncImport: (session) => invoke<void>("sync_import", { session }),
  deleteSession: (id: string) => invoke<void>("delete_session", { id }),
  deleteLegacySessions: () => invoke<number>("delete_legacy_sessions"),
  asrStatus: () => invoke<AsrStatus>("asr_status"),

  asrSetup: (onEvent) => {
    const channel = new Channel<AsrSetupEvent>();
    channel.onmessage = onEvent;
    return invoke<void>("asr_setup", { onEvent: channel });
  },

  asrSelfTest: () => invoke<AsrSelfTestResult>("asr_self_test"),
  openDataFolder: () => invoke<void>("open_data_folder"),
  openConfigFolder: () => invoke<void>("open_config_folder"),
  openSessionFolder: (id: string) => invoke<void>("open_session_folder", { id }),
  openPackFolder: () => invoke<void>("open_pack_folder"),
  openWindowsPrivacySettings: (kind) => invoke<void>("open_windows_privacy_settings", { kind }),
  resolveMediaUrl: (absPath: string) => convertFileSrc(absPath),

  onMigrationProgress: (handler) =>
    listen<MigrationStatus>("migration://progress", (event) => handler(event.payload)),
  onJobUpdate: (handler) => listen<JobUpdateEvent>("job://update", (event) => handler(event.payload)),
  onRecordingStarted: (handler) =>
    listen<RecordingStartedEvent>("recording://started", (event) => handler(event.payload)),
  onRecordingStopped: (handler) =>
    listen<RecordingStoppedEvent>("recording://stopped", (event) => handler(event.payload)),
  onAsrStatus: (handler) => listen<AsrStatus>("asr://status", (event) => handler(event.payload)),
};
