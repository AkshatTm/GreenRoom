"use client";

import { useCallback, useState } from "react";
import { Checklist } from "@/components/review/checklist";
import { ReviewPlayer } from "@/components/review/review-player";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { itemIdsForPass, thresholds, type PassDefinition, type PassId } from "@/lib/config";
import { findUnrated, selfScore, type Ratings } from "@/lib/scoring";
import type { ReviewView } from "@/lib/session-service";

type PassPanelProps = {
  sessionId: string;
  definition: PassDefinition;
  savedReview: ReviewView | undefined;
  recordingDurationMs: number;
  isLastPass: boolean;
  onSave: (pass: PassId, ratings: Ratings, notes: string) => Promise<string | null>;
};

export function PassPanel({ sessionId, definition, savedReview, recordingDurationMs, isLastPass, onSave }: PassPanelProps) {
  const [ratings, setRatings] = useState<Ratings>(savedReview?.ratings ?? {});
  const [notes, setNotes] = useState(savedReview?.notes ?? "");
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const itemIds = itemIdsForPass(definition.pass);
  const ratedCount = itemIds.length - findUnrated(itemIds, ratings).length;

  const rate = useCallback((itemId: string, rating: number) => {
    setRatings((current) => ({ ...current, [itemId]: rating }));
    setHighlightedIds((current) => current.filter((id) => id !== itemId));
  }, []);

  async function save() {
    const unrated = findUnrated(itemIds, ratings);
    if (unrated.length > 0) {
      setHighlightedIds(unrated);
      setErrorMessage(`Rate every item before saving. ${unrated.length} left.`);
      return;
    }
    setSaving(true);
    setErrorMessage(await onSave(definition.pass, ratings, notes));
    setSaving(false);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ReviewPlayer
        src={`/api/sessions/${sessionId}/recording`}
        pass={definition.pass}
        fallbackDurationMs={recordingDurationMs}
        speeds={thresholds.playback_speeds}
        seekStepSeconds={thresholds.seek_step_seconds}
      />
      <Card className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">{definition.title}</h2>
          <span className="text-xs text-slate-400">
            {ratedCount}/{itemIds.length} rated · ↑/↓ select · 0/1/2 rate
          </span>
        </div>
        <Checklist definition={definition} ratings={ratings} highlightedIds={highlightedIds} onRate={rate} />
        <textarea
          aria-label="Notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Notes for this pass"
          className="min-h-24 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm"
        />
        {errorMessage ? (
          <p data-testid="save-error" className="text-sm text-red-400">
            {errorMessage}
          </p>
        ) : null}
        <div className="flex items-center justify-between">
          <span data-testid="live-score" className="text-sm text-slate-300">
            Self-score: {selfScore(ratings, itemIds)}/100
          </span>
          <Button onClick={() => void save()} disabled={saving}>
            {savedReview ? "Save changes" : isLastPass ? "Save and finish passes" : "Save and continue"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
