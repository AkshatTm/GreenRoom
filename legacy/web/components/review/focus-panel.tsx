"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type FocusPanelProps = {
  previousFocus: string | null;
  onFinish: (answer: { focusDone: boolean; focusNote: string } | null) => Promise<string | null>;
};

export function FocusPanel({ previousFocus, onFinish }: FocusPanelProps) {
  const [focusDone, setFocusDone] = useState<boolean | null>(null);
  const [focusNote, setFocusNote] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const hasFocus = previousFocus !== null && previousFocus.trim().length > 0;
  const canFinish = !hasFocus || focusDone !== null;

  async function finish() {
    const answer = hasFocus && focusDone !== null ? { focusDone, focusNote } : null;
    setErrorMessage(await onFinish(answer));
  }

  return (
    <Card className="mx-auto max-w-xl space-y-4">
      <h2 className="text-lg font-semibold">Yesterday&apos;s focus check</h2>
      {hasFocus ? (
        <>
          <p className="text-slate-300">{previousFocus}</p>
          <div className="flex gap-3">
            <Button variant={focusDone === true ? "primary" : "secondary"} onClick={() => setFocusDone(true)}>
              Yes, I worked on it
            </Button>
            <Button variant={focusDone === false ? "primary" : "secondary"} onClick={() => setFocusDone(false)}>
              No
            </Button>
          </div>
          <textarea
            aria-label="Focus note"
            value={focusNote}
            onChange={(event) => setFocusNote(event.target.value)}
            placeholder="Note"
            className="min-h-20 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm"
          />
        </>
      ) : (
        <p data-testid="no-previous-focus" className="text-slate-400">
          No previous focus
        </p>
      )}
      {errorMessage ? <p className="text-sm text-red-400">{errorMessage}</p> : null}
      <Button onClick={() => void finish()} disabled={!canFinish}>
        Finish and open summary
      </Button>
    </Card>
  );
}
