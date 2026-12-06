"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FocusPanel } from "@/components/review/focus-panel";
import { PassPanel } from "@/components/review/pass-panel";
import { cn } from "@/lib/cn";
import { passDefinition, passDefinitions, passOrder, type PassId } from "@/lib/config";
import { isPassUnlocked, nextStep, type ReviewStep } from "@/lib/review-flow";
import type { Ratings } from "@/lib/scoring";
import type { SessionDetail } from "@/lib/session-service";

type StepperEntry = { step: ReviewStep; label: string; unlocked: boolean; completed: boolean };

function buildStepper(detail: SessionDetail): StepperEntry[] {
  const passEntries = passDefinitions.map((definition) => ({
    step: definition.pass as ReviewStep,
    label: definition.title,
    unlocked: isPassUnlocked(definition.pass, detail.completedPasses),
    completed: detail.completedPasses.includes(definition.pass),
  }));
  const allPassesDone = detail.completedPasses.length === passOrder.length;
  return [
    ...passEntries,
    { step: "focus", label: "Focus check", unlocked: allPassesDone, completed: detail.session.focusDone !== null },
  ];
}

async function sendJson(url: string, body: unknown): Promise<{ ok: boolean; data: unknown }> {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: response.ok, data: await response.json() };
}

export function ReviewFlow({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [selectedStep, setSelectedStep] = useState<ReviewStep | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/sessions/${sessionId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Session not found");
        setDetail((await response.json()) as SessionDetail);
      })
      .catch((error: Error) => setLoadError(error.message));
  }, [sessionId]);

  const savePass = useCallback(
    async (pass: PassId, ratings: Ratings, notes: string): Promise<string | null> => {
      const result = await sendJson(`/api/sessions/${sessionId}/reviews/${pass}`, { ratings, notes });
      if (!result.ok) return (result.data as { error?: string }).error ?? "Saving failed";
      const updated = result.data as SessionDetail;
      setDetail(updated);
      setSelectedStep(nextStep(updated.completedPasses, updated.session.focusDone !== null));
      return null;
    },
    [sessionId],
  );

  const finishFocus = useCallback(
    async (answer: { focusDone: boolean; focusNote: string } | null): Promise<string | null> => {
      if (answer) {
        const result = await sendJson(`/api/sessions/${sessionId}/focus`, answer);
        if (!result.ok) return (result.data as { error?: string }).error ?? "Saving failed";
      }
      router.push(`/session/${sessionId}`);
      return null;
    },
    [router, sessionId],
  );

  if (loadError) return <p className="text-red-400">{loadError}</p>;
  if (!detail) return <p className="text-slate-400">Loading session...</p>;

  const currentStep = selectedStep ?? nextStep(detail.completedPasses, detail.session.focusDone !== null);
  const activeStep: ReviewStep = currentStep === "done" ? "focus" : currentStep;
  const stepper = buildStepper(detail);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-widest text-slate-400">Session #{detail.session.sessionNumber}</p>
        <h1 className="text-xl font-semibold">{detail.session.topic}</h1>
      </div>
      <ol className="flex flex-wrap gap-2" aria-label="Review steps">
        {stepper.map((entry, index) => (
          <li key={entry.step}>
            <button
              type="button"
              disabled={!entry.unlocked}
              data-testid={`step-${entry.step}`}
              data-state={entry.completed ? "completed" : entry.unlocked ? "open" : "locked"}
              onClick={() => setSelectedStep(entry.step)}
              className={cn(
                "rounded-full border px-4 py-1.5 text-sm",
                entry.step === activeStep ? "border-sky-500 bg-sky-500/10 text-sky-300" : "border-slate-700 text-slate-300",
                entry.completed && "border-emerald-600",
                !entry.unlocked && "cursor-not-allowed opacity-40",
              )}
            >
              {index + 1}. {entry.label}
              {entry.completed ? " ✓" : ""}
            </button>
          </li>
        ))}
      </ol>
      {activeStep === "focus" ? (
        <FocusPanel previousFocus={detail.session.previousFocus} onFinish={finishFocus} />
      ) : (
        <PassPanel
          key={activeStep}
          sessionId={sessionId}
          definition={passDefinition(activeStep)}
          savedReview={detail.reviews.find((review) => review.pass === activeStep)}
          recordingDurationMs={detail.session.recordingDurationMs}
          isLastPass={activeStep === passOrder[passOrder.length - 1]}
          onSave={savePass}
        />
      )}
    </div>
  );
}
