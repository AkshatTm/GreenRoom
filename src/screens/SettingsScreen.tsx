import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  api,
  type AppInfo,
  type AppSettings,
  type AsrSelfTestResult,
  type DevicesResponse,
} from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button, Panel } from "@/components/ui";

export function SettingsScreen() {
  const navigate = useNavigate();
  const { showToast } = useAppContext();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [devices, setDevices] = useState<DevicesResponse | null>(null);
  const [probing, setProbing] = useState(false);
  const [testingAsr, setTestingAsr] = useState(false);
  const [testResult, setTestResult] = useState<AsrSelfTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const [appInfo, currentSettings, devList] = await Promise.all([
        api.appInfo(),
        api.getSettings(),
        api.listDevices().catch(() => ({
          cameras: [],
          mics: [],
          micMeterFallback: false,
          cameraFallbackNotice: null,
          micFallbackNotice: null,
        })),
      ]);
      setInfo(appInfo);
      setSettings(currentSettings);
      setDevices(devList);
    }
    void load();
  }, []);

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
                void updateSetting(
                  "asrModel",
                  event.target.value as AppSettings["asrModel"],
                )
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
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void api.openDataFolder()}>
            Open data folder
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void api.openConfigFolder()}>
            Open config folder
          </Button>
        </div>
      </Panel>

      <Panel>
        <h2 className="m-0 text-[20px] font-semibold text-text">About</h2>
        <p className="tabular-nums mt-2 mb-0 text-[14px] text-text-muted">
          SpeakMirror version {info?.version ?? "2.0.0"} — local-only Windows desktop edition.
        </p>
      </Panel>
    </div>
  );
}
