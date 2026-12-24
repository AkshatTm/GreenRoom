import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Check, ExternalLink, TriangleAlert } from "lucide-react";
import { useNavigate } from "react-router";
import {
  api,
  isWeb,
  type AppInfo,
  type AppSettings,
  type AsrSelfTestResult,
  type DevicesResponse,
} from "@/api";
import { errorMessage } from "@/lib/format";
import { useAppContext } from "@/components/AppContext";
import { Button, Dialog, EmptyState } from "@/components/ui";

const githubDocsBase = "https://github.com/AkshatTm/GreenRoom/blob/main";

const docLinks = [
  ["User guide", "USER_GUIDE.md"],
  ["Marking scheme", "MARKING_SCHEME.md"],
  ["Scoring reference", "SCORING.md"],
  ["Troubleshooting", "TROUBLESHOOTING.md"],
] as const;

const selectClass =
  "h-10 w-full min-w-0 rounded-control border border-border bg-surface-2 px-3 text-[14px] text-text disabled:opacity-40";
const fieldClass = "flex min-w-0 flex-col gap-1.5";
const labelClass = "text-[13px] text-text-muted";
const checkRowClass =
  "flex min-h-10 cursor-pointer items-center gap-3 text-[14px] text-text";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-border py-8 lg:grid-cols-[180px_minmax(0,1fr)] lg:gap-8">
      <h2 className="m-0 text-[16px] font-semibold text-text">{title}</h2>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 text-[13px] text-amber">
      <TriangleAlert
        aria-hidden="true"
        size={17}
        strokeWidth={1.8}
        className="mt-0.5 shrink-0"
      />
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 break-words">
        {children}
      </div>
    </div>
  );
}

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

  const [loadFailed, setLoadFailed] = useState(false);

  const loadAll = useCallback(async () => {
    setLoadFailed(false);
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
      isWeb ? Promise.resolve([]) : api.listSessions().catch(() => []),
    ]);
    setInfo(appInfo);
    setSettings(currentSettings);
    setDevices(devList);
    setLegacyCount(sessionRows.filter((s) => s.schemeVersion === 0).length);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadAll().catch(() => setLoadFailed(true));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadAll]);

  const updateSetting = async <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K],
  ) => {
    if (!settings) return;
    try {
      const updated = await api.saveSettings({ [key]: value });
      setSettings(updated);
      showToast("Settings saved");
    } catch (error) {
      showToast(errorMessage(error, "Could not save the setting"));
    }
  };

  const handleReprobe = async () => {
    setProbing(true);
    try {
      const encoder = await api.reprobeEncoder();
      setInfo((prev) => (prev ? { ...prev, encoder } : prev));
      setSettings((prev) => (prev ? { ...prev, encoder } : prev));
      showToast(`Encoder set to ${encoder}`);
    } catch (error) {
      showToast(errorMessage(error, "Could not check the encoder"));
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
      setTestError(errorMessage(err, "Transcription test failed"));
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
    } catch (error) {
      setConfirmLegacyOpen(false);
      showToast(errorMessage(error, "Could not delete legacy sessions"));
      await loadAll().catch(() => setLoadFailed(true));
    } finally {
      setDeletingLegacy(false);
    }
  };

  const openFolder = async (open: () => Promise<void>) => {
    try {
      await open();
    } catch (error) {
      showToast(errorMessage(error, "Could not open the folder"));
    }
  };

  const effectiveSkips =
    settings?.maxTopicSkips ?? rubric.thresholds.max_topic_skips;
  const skipOptions = Array.from(
    new Set([0, 1, 2, 3, 4, 5, effectiveSkips]),
  ).sort((a, b) => a - b);

  const deviceSelect = (
    key: "cameraName" | "micName",
    label: string,
    fallback: string,
    list: Array<{ name: string }>,
  ) => {
    const saved = settings?.[key] ?? "";
    return (
      <label className={fieldClass}>
        <span className={labelClass}>{label}</span>
        <select
          value={saved}
          disabled={!settings}
          onChange={(event) =>
            void updateSetting(key, event.target.value || null)
          }
          className={selectClass}
        >
          <option value="">{fallback}</option>
          {saved && !list.some((device) => device.name === saved) && (
            <option value={saved}>{saved} (not connected)</option>
          )}
          {list.map((device) => (
            <option key={device.name} value={device.name}>
              {device.name}
            </option>
          ))}
        </select>
      </label>
    );
  };

  return (
    <div className="flex max-w-[880px] flex-col">
      <div className="flex items-center justify-between gap-4 pb-8">
        <h1 className="m-0 text-[28px] leading-tight font-semibold text-text">
          Settings
        </h1>
        {!isWeb && (
          <Button variant="secondary" onClick={() => navigate("/setup")}>
            Open setup
          </Button>
        )}
      </div>

      {loadFailed && (
        <EmptyState
          className="mb-8"
          message="Settings could not be loaded."
          action={
            <Button
              variant="secondary"
              onClick={() => void loadAll().catch(() => setLoadFailed(true))}
            >
              Try again
            </Button>
          }
        />
      )}

      <Section title="Devices">
        <div className="grid gap-4 sm:grid-cols-2">
          {deviceSelect(
            "cameraName",
            "Camera",
            "First available camera",
            devices?.cameras ?? [],
          )}
          {deviceSelect(
            "micName",
            "Microphone",
            "First available microphone",
            devices?.mics ?? [],
          )}
          <label className={fieldClass}>
            <span className={labelClass}>Resolution</span>
            <select
              value={settings?.resolution ?? "720p"}
              disabled={!settings}
              onChange={(event) =>
                void updateSetting(
                  "resolution",
                  event.target.value as "720p" | "1080p",
                )
              }
              className={selectClass}
            >
              <option value="720p">1280 × 720</option>
              <option value="1080p">1920 × 1080</option>
            </select>
          </label>
          {!isWeb && (
            <label className={fieldClass}>
              <span className={labelClass}>Frame rate</span>
              <select
                value={String(settings?.fps ?? 30)}
                disabled={!settings}
                onChange={(event) =>
                  void updateSetting("fps", Number(event.target.value))
                }
                className={selectClass}
              >
                <option value="30">30 fps</option>
              </select>
            </label>
          )}
        </div>
        {isWeb &&
          devices &&
          (devices.cameras.length === 0 || devices.mics.length === 0) && (
            <Notice>
              <span>
                Allow camera and microphone access in your browser to choose a
                device.
              </span>
            </Notice>
          )}
        <label className={checkRowClass}>
          <input
            type="checkbox"
            checked={settings?.framingGuideDefault ?? true}
            disabled={!settings}
            onChange={(event) =>
              void updateSetting("framingGuideDefault", event.target.checked)
            }
            className="h-4 w-4 shrink-0 accent-cue"
          />
          <span>Show framing guide by default on Device check</span>
        </label>
      </Section>

      <Section title="Practice">
        <label className={`${fieldClass} sm:max-w-[320px]`}>
          <span className={labelClass}>Max topic skips per session</span>
          <select
            value={String(effectiveSkips)}
            disabled={!settings}
            onChange={(event) =>
              void updateSetting("maxTopicSkips", Number(event.target.value))
            }
            className={selectClass}
          >
            {skipOptions.map((n) => (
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
        <label className={checkRowClass}>
          <input
            type="checkbox"
            checked={settings?.includeSchemeInPack ?? false}
            disabled={!settings}
            onChange={(event) =>
              void updateSetting("includeSchemeInPack", event.target.checked)
            }
            className="h-4 w-4 shrink-0 accent-cue"
          />
          <span>Include marking scheme in evaluator pack</span>
        </label>
      </Section>

      {!isWeb && (
        <>
          <Section title="Recording">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className={labelClass}>Video encoder</div>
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
                loading={probing}
                onClick={() => void handleReprobe()}
              >
                Re-check encoder
              </Button>
            </div>
          </Section>

          <Section title="Transcription">
            <label className="flex cursor-pointer items-start gap-3 text-[14px] text-text">
              <input
                type="checkbox"
                checked={settings?.transcription !== false}
                disabled={!settings}
                onChange={(event) => void updateSetting("transcription", event.target.checked)}
                className="mt-1 accent-cue"
              />
              <span>
                Transcribe takes
                <span className="block text-[13px] text-text-muted">
                  Gives transcripts, pauses and filler counts, and needs about 5 GB of memory while it
                  works. Turn it off on computers with 8 GB or less.
                </span>
              </span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={fieldClass}>
                <span className={labelClass}>Model size</span>
                <select
                  value={settings?.asrModel ?? "turbo"}
                  disabled={!settings}
                  onChange={(event) =>
                    void updateSetting(
                      "asrModel",
                      event.target.value as AppSettings["asrModel"],
                    )
                  }
                  className={selectClass}
                >
                  <option value="small">small (fastest, lowest VRAM)</option>
                  <option value="medium">
                    medium (balanced, fits in 4 GB VRAM)
                  </option>
                  <option value="turbo">
                    turbo (default, fast on RTX 2050)
                  </option>
                  <option value="large">
                    large (may not fit in 4 GB VRAM)
                  </option>
                </select>
              </label>
              <label className={fieldClass}>
                <span className={labelClass}>Compute device</span>
                <select
                  value={settings?.asrDevice ?? "cuda"}
                  disabled={!settings}
                  onChange={(event) =>
                    void updateSetting(
                      "asrDevice",
                      event.target.value as "cuda" | "cpu",
                    )
                  }
                  className={selectClass}
                >
                  <option value="cuda">CUDA (NVIDIA GPU)</option>
                  <option value="cpu">CPU (float32, slower)</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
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
            <div aria-live="polite">
              {testError && (
                <p className="m-0 flex items-start gap-2 text-[13px] break-words text-tally">
                  <TriangleAlert
                    aria-hidden="true"
                    size={17}
                    strokeWidth={1.8}
                    className="shrink-0"
                  />
                  <span className="min-w-0">{testError}</span>
                </p>
              )}
              {testResult && (
                <div className="text-[13px]">
                  <div className="tabular-nums flex items-start gap-2 text-done">
                    <Check
                      aria-hidden="true"
                      size={17}
                      strokeWidth={1.8}
                      className="shrink-0"
                    />
                    <span>
                      Passed on {testResult.device} ({testResult.model},{" "}
                      {testResult.dtype}) in {testResult.seconds.toFixed(1)} s
                    </span>
                  </div>
                  <div className="mt-1 text-text">
                    {testResult.transcriptText}
                  </div>
                </div>
              )}
            </div>
          </Section>
        </>
      )}

      <Section title="Data">
        {isWeb ? (
          <p className="m-0 text-[14px] text-text-muted">
            Recordings stay in this browser and clearing site data deletes them,
            so export anything you want to keep.
          </p>
        ) : (
          <>
            <div>
              <div className={labelClass}>Data folder</div>
              <div className="mt-1 text-[14px] break-all text-text">
                {info?.dataDir ?? "Loading data folder…"}
              </div>
            </div>

            {settings?.configUpgradeNotice && (
              <Notice>
                <span>{settings.configUpgradeNotice}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    void updateSetting("configUpgradeNotice", null)
                  }
                >
                  Dismiss
                </Button>
              </Notice>
            )}
            {info?.configFallbackNotices.map((notice) => (
              <Notice key={notice}>{notice}</Notice>
            ))}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => void openFolder(api.openDataFolder)}
              >
                Open data folder
              </Button>
              <Button
                variant="secondary"
                onClick={() => void openFolder(api.openConfigFolder)}
              >
                Open config folder
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="danger"
                disabled={legacyCount === 0}
                onClick={() => setConfirmLegacyOpen(true)}
              >
                {legacyCount > 0
                  ? `Delete legacy sessions (${legacyCount})`
                  : "Delete legacy sessions"}
              </Button>
              {legacyCount === 0 && settings && (
                <span className="text-[13px] text-text-muted">
                  No legacy sessions.
                </span>
              )}
            </div>
          </>
        )}
      </Section>

      <Section title="About">
        <p className="tabular-nums m-0 text-[14px] text-text-muted">
          Green Room{info?.version ? ` ${info.version}` : ""},{" "}
          {isWeb ? "browser edition" : "a local-only Windows desktop app"}.
        </p>
        <div className="flex flex-wrap items-center gap-x-6 text-[13px]">
          {docLinks.map(([label, file]) => (
            <a
              key={file}
              href={`${githubDocsBase}/docs/${file}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 text-cue underline underline-offset-4 hover:text-cue-strong md:min-h-8"
            >
              {label}
              <ExternalLink aria-hidden="true" size={16} strokeWidth={1.8} />
            </a>
          ))}
        </div>
      </Section>

      <Dialog
        open={confirmLegacyOpen}
        title="Delete legacy sessions"
        onClose={() => setConfirmLegacyOpen(false)}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmLegacyOpen(false)}
            >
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
