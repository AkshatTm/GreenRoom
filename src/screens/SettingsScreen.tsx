import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  api,
  type AppInfo,
  type AppSettings,
  type AsrSelfTestResult,
  type DevicesResponse,
} from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button, Dialog, Panel } from "@/components/ui";

const githubDocsBase = "https://github.com/AkshatTm/GreenRoom/blob/main";

export function SettingsScreen() {
  const navigate = useNavigate();
  const { showToast, rubric, refreshStreak } = useAppContext();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [devices, setDevices] = useState<DevicesResponse | null>(null);
  const [legacyCount, setLegacyCount] = useState(0);
  const [confirmLegacyOpen, setConfirmLegacyOpen] = useState(false);
  const [deletingLegacy, setDeletingLegacy] = useState(false);
  const [probing, setProbing] = useState(false);
  const [testingAsr, setTestingAsr] = useState(false);
  const [testResult, setTestResult] = useState<AsrSelfTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [appInfo, currentSettings, devList, sessionRows] = await Promise.all([
      api.appInfo(),
      api.getSettings(),
      api.listDevices().catch(() => ({
        cameras: [],
        mics: [],
        micMeterFallback: false,
        cameraFallbackNotice: null,
        micFallbackNotice: null,
      })),
      api.listSessions().catch(() => []),
    ]);
    setInfo(appInfo);
    setSettings(currentSettings);
    setDevices(devList);
    setLegacyCount(sessionRows.filter((s) => s.schemeVersion === 0).length);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadAll]);

  const updateSetting = async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    if (!settings) return;
    const updated = await api.saveSettings({ [key]: value });
    setSettings(updated);
    showToast("Settings saved");
  };

  const handleReprobe = async () => {
    setProbing(true);
    try {
      const encoder = await api.reprobeEncoder();
      setInfo((prev) => (prev ? { ...prev, encoder } : prev));
      setSettings((prev) => (prev ? { ...prev, encoder } : prev));
      showToast(`Encoder set to ${encoder}`);
    } finally {
      setProbing(false);
    }
  };

  const handleSelfTest = async () => {
    setTestingAsr(true);
    setTestError(null);
    setTestResult(null);
    try {
      const res = await api.asrSelfTest();
      setTestResult(res);
      showToast("Transcription test passed");
    } catch (err) {
      const message =
        err && typeof err === "object" && "message" in err
          ? String((err as { message: string }).message)
          : "Transcription test failed";
      setTestError(message);
    } finally {
      setTestingAsr(false);
    }
  };

  const handleDeleteLegacy = async () => {
    setDeletingLegacy(true);
    try {
      const deleted = await api.deleteLegacySessions();
      setConfirmLegacyOpen(false);
      setLegacyCount(0);
      showToast(
        deleted === 1
          ? "1 legacy session moved to Recycle Bin"
          : `${deleted} legacy sessions moved to Recycle Bin`,
      );
      await refreshStreak();
    } finally {
      setDeletingLegacy(false);
    }
  };

  const effectiveSkips = settings?.maxTopicSkips ?? rubric.thresholds.max_topic_skips;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="m-0 text-[28px] font-semibold leading-tight text-text">Settings</h1>
        <Button variant="secondary" size="sm" onClick={() => navigate("/setup")}>
          Open setup
        </Button>
      </div>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">Devices</h2>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-text-muted">Camera</span>
            <select
              value={settings?.cameraName ?? ""}
              onChange={(event) => void updateSetting("cameraName", event.target.value || null)}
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
              onChange={(event) => void updateSetting("micName", event.target.value || null)}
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
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-text-muted">Resolution</span>
            <select
              value={settings?.resolution ?? "720p"}
              onChange={(event) =>
                void updateSetting("resolution", event.target.value as "720p" | "1080p")
              }
              className="h-10 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
            >
              <option value="720p">1280 × 720</option>
              <option value="1080p">1920 × 1080</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-text-muted">Frame rate</span>
            <select
              value={String(settings?.fps ?? 30)}
              onChange={(event) => void updateSetting("fps", Number(event.target.value))}
              className="h-10 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
            >
              <option value="30">30 fps</option>
            </select>
          </label>
        </div>

        <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[14px] text-text">
          <input
            type="checkbox"
            checked={settings?.framingGuideDefault ?? true}
            onChange={(event) =>
              void updateSetting("framingGuideDefault", event.target.checked)
            }
            className="h-4 w-4 accent-cue"
          />
          <span>Show framing guide by default on Device check</span>
        </label>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">Practice</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-text-muted">
              Max topic skips per session
            </span>
            <select
              value={String(effectiveSkips)}
              onChange={(event) =>
                void updateSetting("maxTopicSkips", Number(event.target.value))
              }
              className="h-10 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
            >
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={String(n)}>
                  {n === 0
                    ? "0 (skipping disabled)"
                    : n === rubric.thresholds.max_topic_skips
                      ? `${n} (default)`
                      : String(n)}
                </option>
              ))}
            </select>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 self-end pb-2 text-[14px] text-text">
            <input
              type="checkbox"
              checked={settings?.includeSchemeInPack ?? false}
              onChange={(event) =>
                void updateSetting("includeSchemeInPack", event.target.checked)
              }
              className="h-4 w-4 accent-cue"
            />
            <span>Include marking scheme in evaluator pack</span>
          </label>
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">Recording</h2>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[12px] font-medium text-text-muted">Video encoder</div>
            <div className="mt-1 text-[14px] text-text">
              {info?.encoder === "h264_nvenc"
                ? "NVIDIA NVENC (h264_nvenc)"
                : info?.encoder
                  ? `CPU encoding (${info.encoder})`
                  : "Not probed yet"}
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={probing}
            onClick={() => void handleReprobe()}
          >
            Re-check
          </Button>
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">Transcription</h2>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-text-muted">Model size</span>
            <select
              value={settings?.asrModel ?? "turbo"}
              onChange={(event) =>
                void updateSetting("asrModel", event.target.value as AppSettings["asrModel"])
              }
              className="h-10 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
            >
              <option value="small">small (fastest, lowest VRAM)</option>
              <option value="medium">medium (balanced, fits in 4 GB VRAM)</option>
              <option value="turbo">turbo (default, fast on RTX 2050)</option>
              <option value="large">large (may not fit in 4 GB VRAM)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-text-muted">Compute device</span>
            <select
              value={settings?.asrDevice ?? "cuda"}
              onChange={(event) =>
                void updateSetting("asrDevice", event.target.value as "cuda" | "cpu")
              }
              className="h-10 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text"
            >
              <option value="cuda">CUDA (NVIDIA GPU)</option>
              <option value="cpu">CPU (float32, slower)</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            loading={testingAsr}
            onClick={() => void handleSelfTest()}
          >
            Test transcription
          </Button>
          {info?.gpuName && (
            <span className="text-[13px] text-text-muted">
              {info.gpuName}
              {info.driverVersion ? ` (driver ${info.driverVersion})` : ""}
            </span>
          )}
        </div>
        {testError && <p className="mt-3 mb-0 text-[13px] text-tally">{testError}</p>}
        {testResult && (
          <div className="mt-3 rounded-control border border-border bg-bg p-3 text-[13px]">
            <div className="tabular-nums text-done">
              Passed on {testResult.device} ({testResult.model}, {testResult.dtype}) in{" "}
              {testResult.seconds.toFixed(1)} s
            </div>
            <div className="mt-1 text-text">{testResult.transcriptText}</div>
          </div>
        )}
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">Data</h2>
        <div className="mt-3 text-[14px] text-text-muted">
          {info?.dataDir ?? "Loading data folder…"}
        </div>

        {settings?.configUpgradeNotice && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-control border border-amber bg-surface-2 px-3 py-2 text-[13px] text-amber">
            <span>{settings.configUpgradeNotice}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void updateSetting("configUpgradeNotice", null)}
            >
              Dismiss
            </Button>
          </div>
        )}

        {info && info.configFallbackNotices.length > 0 && (
          <div className="mt-3 flex flex-col gap-1 rounded-control border border-amber bg-surface-2 px-3 py-2 text-[13px] text-amber">
            {info.configFallbackNotices.map((notice) => (
              <div key={notice}>{notice}</div>
            ))}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void api.openDataFolder()}>
            Open data folder
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void api.openConfigFolder()}>
            Open config folder
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={legacyCount === 0}
            onClick={() => setConfirmLegacyOpen(true)}
          >
            {legacyCount > 0
              ? `Delete legacy sessions (${legacyCount})`
              : "Delete legacy sessions"}
          </Button>
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">About</h2>
        <p className="tabular-nums mt-2 mb-0 text-[14px] text-text-muted">
          Green Room version {info?.version ?? "3.0.0"} — local-only Windows desktop edition.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-[13px]">
          <a
            href={`${githubDocsBase}/docs/USER_GUIDE.md`}
            target="_blank"
            rel="noreferrer"
            className="text-cue hover:text-cue-strong"
          >
            User guide
          </a>
          <a
            href={`${githubDocsBase}/docs/MARKING_SCHEME.md`}
            target="_blank"
            rel="noreferrer"
            className="text-cue hover:text-cue-strong"
          >
            Marking scheme
          </a>
          <a
            href={`${githubDocsBase}/docs/SCORING.md`}
            target="_blank"
            rel="noreferrer"
            className="text-cue hover:text-cue-strong"
          >
            Scoring reference
          </a>
          <a
            href={`${githubDocsBase}/docs/TROUBLESHOOTING.md`}
            target="_blank"
            rel="noreferrer"
            className="text-cue hover:text-cue-strong"
          >
            Troubleshooting
          </a>
        </div>
      </Panel>

      <Dialog
        open={confirmLegacyOpen}
        title="Delete legacy sessions"
        onClose={() => setConfirmLegacyOpen(false)}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmLegacyOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deletingLegacy}
              onClick={() => void handleDeleteLegacy()}
            >
              Move to Recycle Bin
            </Button>
          </>
        }
      >
        <p className="m-0">
          {legacyCount === 1
            ? "1 legacy session (made with the old checklist) and its recording will be moved to the Windows Recycle Bin."
            : `${legacyCount} legacy sessions (made with the old checklist) and their recordings will be moved to the Windows Recycle Bin.`}
        </p>
      </Dialog>
    </div>
  );
}
