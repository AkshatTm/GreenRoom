"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { buildCustomTopic, type Topic } from "@/lib/topics";

type TopicStageProps = {
  topic: Topic;
  onReroll: () => void;
  onCustom: (topic: Topic) => void;
  onStart: () => void;
};

export function TopicStage({ topic, onReroll, onCustom, onStart }: TopicStageProps) {
  const [customText, setCustomText] = useState("");
  const [customOpen, setCustomOpen] = useState(false);

  function submitCustom() {
    const custom = buildCustomTopic(customText);
    if (!custom) return;
    onCustom(custom);
    setCustomOpen(false);
    setCustomText("");
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-3 py-10 text-center">
        <p className="text-xs uppercase tracking-widest text-slate-400">{topic.category}</p>
        <h1 data-testid="topic-text" className="text-3xl font-semibold leading-snug">
          {topic.text}
        </h1>
      </Card>
      {customOpen ? (
        <Card className="space-y-3">
          <label htmlFor="custom-topic" className="text-sm text-slate-300">
            Your own topic
          </label>
          <input
            id="custom-topic"
            value={customText}
            onChange={(event) => setCustomText(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && submitCustom()}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
            autoFocus
          />
          <div className="flex gap-3">
            <Button onClick={submitCustom} disabled={customText.trim().length === 0}>
              Use this topic
            </Button>
            <Button variant="ghost" onClick={() => setCustomOpen(false)}>
              Cancel
            </Button>
          </div>
        </Card>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={onReroll}>
          Reroll
        </Button>
        <Button variant="secondary" onClick={() => setCustomOpen(true)}>
          Custom
        </Button>
        <Button onClick={onStart}>Start research</Button>
      </div>
    </div>
  );
}
