import { useEffect, useState } from "react";
import { Check, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { Navigate, useNavigate } from "react-router";
import brandIconUrl from "@brand/greenroom-icon.svg";
import { api, isWeb, type AsrSetupEvent } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button } from "@/components/ui";

type StepKey = "driver" | "env" | "model" | "selftest";

type StepState = {
  title: string;
  size: string;
  status: "idle" | "running" | "done" | "warning" | "error";
  progress: number;
  message: string;
  onFailure: string;
};

const initialSteps: Record<StepKey, StepState> = {
  driver: {
    title: "Check NVIDIA driver",
    size: "Local check",
    status: "idle",
    progress: 0,
    message: "Checks for nvidia-smi and GPU VRAM.",
    onFailure:
      "Without an NVIDIA GPU, setup continues on the CPU. Transcription is much slower.",
  },
  env: {
    title: "Create Python environment",
    size: "~2.8 GB download",
    status: "idle",
    progress: 0,
    message: "Installs pinned Python 3.11, PyTorch CUDA, and CrisperWhisper.",
    onFailure:
      "If it fails, check your connection and free disk space, then retry.",
  },
  model: {
    title: "Download CrisperWhisper 2.0 turbo",
    size: "~1.6 GB download",
    status: "idle",
    progress: 0,
    message: "Stored offline in your app data folder.",
    onFailure: "If the download or model load fails, retry setup.",
  },
  selftest: {
    title: "Test transcription",
    size: "5 s bundled clip",
    status: "idle",
    progress: 0,
    message: "Verifies verbatim word timestamps on your hardware.",
    onFailure:
      "If it fails, retry, or choose a smaller model or the CPU in Settings.",
  },
};

const stepKeys: StepKey[] = ["driver", "env", "model", "selftest"];

const statusLabels: Record<StepState["status"], string> = {
  idle: "Not started",
  running: "Running",
  done: "Done",
  warning: "Warning",
  error: "Failed",
};

let inFlight: Promise<void> | null = null;

function failureText(err: unknown): string {
  return err && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : "Setup failed. Check your connection and retry.";
}

function StepMarker({
  status,
  number,
}: {
  status: StepState["status"];
  number: number;
}) {
  const icon = { size: 17, strokeWidth: 1.8 };
  return (
    <span
      aria-hidden="true"
      className={`tabular-nums flex h-7 w-7 shrink-0 items-center justify-center rounded-pill border text-[13px] ${
        status === "done"
          ? "border-done text-done"
          : status === "warning"
            ? "border-amber text-amber"
            : status === "error"
              ? "border-tally text-tally"
              : status === "running"
                ? "border-cue text-cue"
                : "border-border-strong text-text-muted"
      }`}
    >
      {status === "done" ? (
        <Check {...icon} />
      ) : status === "warning" ? (
        <TriangleAlert {...icon} />
      ) : status === "error" ? (
        <X {...icon} />
      ) : status === "running" ? (
        <LoaderCircle {...icon} className="spinner-ring" />
      ) : (
        number
      )}
    </span>
  );
}

export function SetupScreen() {
  return isWeb ? <Navigate to="/" replace /> : <DesktopSetup />;
}

function DesktopSetup() {
  const navigate = useNavigate();
  const { showToast } = useAppContext();
  const [steps, setSteps] = useState<Record<StepKey, StepState>>(initialSteps);
  const [running, setRunning] = useState(() => inFlight !== null);
  const [resumed] = useState(() => inFlight !== null);
  const [done, setDone] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fail = (message: string) => {
    setErrorMessage(message);
    setSteps((prev) => {
      const next = { ...prev };
      for (const key of stepKeys) {
        if (next[key].status === "running" || next[key].status === "error") {
          next[key] = {
            ...next[key],
            status: "error",
            message: "This step failed.",
          };
        }
      }
      return next;
    });
  };

  useEffect(() => {
    if (!inFlight) return;
    let active = true;
    inFlight.then(
      () => {
        if (!active) return;
        inFlight = null;
        setDone(true);
        setRunning(false);
      },
      (err) => {
        if (!active) return;
        inFlight = null;
        setErrorMessage(failureText(err));
        setRunning(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const handleRun = async () => {
    setRunning(true);
    setErrorMessage(null);
    setSteps(initialSteps);
    try {
      inFlight = api.asrSetup((event: AsrSetupEvent) => {
        if (event.step === "done") {
          setDone(true);
          return;
        }
        if (event.step === "error") {
          fail(event.message);
          return;
        }
        const key = event.step;
        setSteps((prev) => ({
          ...prev,
          [key]: {
            ...prev[key],
            status: event.status,
            progress:
              event.progress ??
              (event.status === "done" ? 1 : prev[key].progress),
            message: event.message,
            size: event.sizeLabel
              ? `${event.sizeLabel} download`
              : prev[key].size,
          },
        }));
      });
      await inFlight;
      setDone(true);
      showToast("Setup complete");
    } catch (err) {
      fail(failureText(err));
    } finally {
      inFlight = null;
      setRunning(false);
    }
  };

  const handleSkip = async () => {
    try {
      await api.saveSettings({ setupSkipped: true });
      navigate("/");
    } catch (err) {
      showToast(failureText(err));
    }
  };

  return (
    <div className="flex max-w-[680px] flex-col gap-8">
      <div>
        <div className="flex items-start gap-3">
          <img
            src={brandIconUrl}
            alt=""
            width={32}
            height={32}
            className="h-8 w-8 shrink-0"
          />
          <h1 className="m-0 text-[28px] leading-tight font-semibold text-text">
            Set up offline transcription
          </h1>
        </div>
        <p className="mt-3 mb-0 text-[16px] text-text-muted">
          Green Room downloads the Python transcription environment and
          CrisperWhisper once. After setup, everything runs offline on your
          machine.
        </p>
      </div>

      <ol className="m-0 list-none divide-y divide-border border-y border-border p-0">
        {stepKeys.map((key, index) => {
          const step = steps[key];
          const percent = Math.round(step.progress * 100);
          return (
            <li key={key} className="flex gap-3 py-5">
              <StepMarker status={step.status} number={index + 1} />
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <h2 className="m-0 text-[16px] font-semibold text-text">
                    {step.title}
                  </h2>
                  <span className="tabular-nums text-[13px] text-text-muted">
                    {step.size}
                  </span>
                </div>
                <p className="mt-1 mb-0 text-[14px] break-words text-text-muted">
                  <span className="sr-only">{statusLabels[step.status]}. </span>
                  {step.message}
                </p>
                {step.status !== "done" && (
                  <p className="mt-1 mb-0 text-[13px] text-text-muted">
                    {step.onFailure}
                  </p>
                )}
                {step.status === "running" && (
                  <div
                    role="progressbar"
                    aria-label={step.title}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent}
                    className="mt-3 h-1.5 overflow-hidden rounded-pill bg-surface-3"
                  >
                    <div
                      className="h-full bg-cue transition-[width] duration-[var(--dur-base)]"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 text-[13px] text-text"
        >
          <TriangleAlert
            aria-hidden="true"
            size={17}
            strokeWidth={1.8}
            className="mt-0.5 shrink-0 text-tally"
          />
          <div
            tabIndex={0}
            className="max-h-40 min-w-0 flex-1 overflow-y-auto break-words whitespace-pre-wrap"
          >
            {errorMessage}
          </div>
        </div>
      )}

      {running && resumed && (
        <p role="status" className="m-0 text-[13px] text-text-muted">
          Setup is still running from earlier. Step progress is not shown here.
        </p>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {done ? (
            <span role="status" className="text-[14px] text-done">
              Setup complete
            </span>
          ) : (
            <Button
              variant="ghost"
              disabled={running}
              onClick={() => void handleSkip()}
            >
              Skip for now
            </Button>
          )}
          {done ? (
            <Button variant="primary" onClick={() => navigate("/")}>
              Open Green Room
            </Button>
          ) : (
            <Button
              variant="primary"
              loading={running}
              onClick={() => void handleRun()}
            >
              {errorMessage ? "Retry setup" : "Start setup"}
            </Button>
          )}
        </div>
        {!done && (
          <p className="m-0 text-[13px] text-text-muted">
            You can skip this now and run setup later from Settings.
          </p>
        )}
      </div>
    </div>
  );
}
