import { useState } from "react";
import { useNavigate } from "react-router";
import brandIconUrl from "@brand/greenroom-icon.svg";
import { api, type AsrSetupEvent } from "@/api";
import { useAppContext } from "@/components/AppContext";
import { Button, Panel } from "@/components/ui";

type StepKey = "driver" | "env" | "model" | "selftest";

type StepState = {
  title: string;
  size: string;
  status: "idle" | "running" | "done" | "warning" | "error";
  progress: number;
  message: string;
};

const initialSteps: Record<StepKey, StepState> = {
  driver: {
    title: "Check NVIDIA driver",
    size: "Local check",
    status: "idle",
    progress: 0,
    message: "Checks for nvidia-smi and GPU VRAM.",
  },
  env: {
    title: "Create Python environment",
    size: "~2.8 GB download",
    status: "idle",
    progress: 0,
    message: "Installs pinned Python 3.11, PyTorch CUDA, and CrisperWhisper.",
  },
  model: {
    title: "Download CrisperWhisper 2.0 turbo",
    size: "~1.6 GB download",
    status: "idle",
    progress: 0,
    message: "Stored offline in your app data folder.",
  },
  selftest: {
    title: "Test transcription",
    size: "5 s bundled clip",
    status: "idle",
    progress: 0,
    message: "Verifies verbatim word timestamps on your hardware.",
  },
};

const stepKeys: StepKey[] = ["driver", "env", "model", "selftest"];

export function SetupScreen() {
  const navigate = useNavigate();
  const { showToast } = useAppContext();
  const [steps, setSteps] = useState<Record<StepKey, StepState>>(initialSteps);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleRun = async () => {
    setRunning(true);
    setErrorMessage(null);
    setSteps(initialSteps);
    try {
      await api.asrSetup((event: AsrSetupEvent) => {
        if (event.step === "done") {
          setDone(true);
          return;
        }
        if (event.step === "error") {
          setErrorMessage(event.message);
          return;
        }
        const key = event.step;
        setSteps((prev) => ({
          ...prev,
          [key]: {
            ...prev[key],
            status: event.status,
            progress: event.progress ?? (event.status === "done" ? 1 : prev[key].progress),
            message: event.message,
            size: event.sizeLabel ?? prev[key].size,
          },
        }));
      });
      setDone(true);
      showToast("Setup complete");
    } catch (err) {
      const msg =
        err && typeof err === "object" && "message" in err
          ? String((err as { message: string }).message)
          : "Setup failed. Check your connection and retry.";
      setErrorMessage(msg);
    } finally {
      setRunning(false);
    }
  };

  const handleSkip = async () => {
    await api.saveSettings({ setupSkipped: true });
    navigate("/");
  };

  return (
    <div className="flex max-w-[720px] flex-col gap-6">
      <div>
        <div className="flex items-center gap-3">
          <img
            src={brandIconUrl}
            alt=""
            width={32}
            height={32}
            className="h-[32px] w-[32px] shrink-0 rounded-[7px]"
          />
          <h1 className="m-0 text-[28px] font-semibold leading-tight text-text">
            Set up offline transcription
          </h1>
        </div>
        <p className="mt-2 mb-0 text-[14px] text-text-muted">
          Green Room downloads the Python transcription environment and CrisperWhisper once. After
          setup, everything runs offline on your machine.
        </p>
      </div>

      <Panel className="flex flex-col gap-5">
        {stepKeys.map((key, index) => {
          const step = steps[key];
          return (
            <div
              key={key}
              className={index > 0 ? "border-t border-border pt-4" : undefined}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`h-2.5 w-2.5 rounded-pill ${
                      step.status === "done"
                        ? "bg-done"
                        : step.status === "warning"
                          ? "bg-amber"
                          : step.status === "error"
                            ? "bg-tally"
                            : step.status === "running"
                              ? "bg-cue"
                              : "bg-surface-3"
                    }`}
                  />
                  <span className="text-[14px] font-medium text-text">{step.title}</span>
                </div>
                <span className="tabular-nums text-[12px] text-text-muted">{step.size}</span>
              </div>
              <p className="mt-1.5 mb-0 pl-5 text-[13px] text-text-muted">{step.message}</p>
              {(step.status === "running" || step.status === "done") && (
                <div className="mt-2.5 ml-5 h-1.5 overflow-hidden rounded-pill bg-surface-3">
                  <div
                    className={`h-full transition-[width] duration-[var(--dur-base)] ${
                      step.status === "done" ? "bg-done" : "bg-cue"
                    }`}
                    style={{ width: `${Math.round(step.progress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          );
        })}

        {errorMessage && (
          <div className="rounded-control border border-tally bg-hl-sound px-3 py-2 text-[13px] text-text">
            {errorMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <Button variant="ghost" disabled={running} onClick={() => void handleSkip()}>
            Skip for now
          </Button>
          {done ? (
            <Button variant="primary" onClick={() => navigate("/")}>
              Open Green Room
            </Button>
          ) : (
            <Button variant="primary" loading={running} onClick={() => void handleRun()}>
              {errorMessage ? "Retry setup" : "Start setup"}
            </Button>
          )}
        </div>
      </Panel>
    </div>
  );
}
