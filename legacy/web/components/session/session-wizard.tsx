"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ResearchStage } from "@/components/session/research-stage";
import { SpeakStage, type SpokenSession } from "@/components/session/speak-stage";
import { TopicStage } from "@/components/session/topic-stage";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useMediaStream } from "@/hooks/use-media-stream";
import { thresholds } from "@/lib/config";
import { allTopics, pickTopic, type Topic } from "@/lib/topics";
import { buildUploadForm, uploadSession } from "@/lib/upload";

type Stage = "topic" | "research" | "speak" | "upload";

export function SessionWizard() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("topic");
  const [topic, setTopic] = useState<Topic | null>(null);
  const [notes, setNotes] = useState("");
  const [spoken, setSpoken] = useState<SpokenSession | null>(null);
  const [uploadFraction, setUploadFraction] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const media = useMediaStream(stage === "research" || stage === "speak");

  useEffect(() => {
    setTopic((current) => current ?? pickTopic(allTopics(), null));
  }, []);

  const reroll = useCallback(() => setTopic((current) => pickTopic(allTopics(), current)), []);
  const startSpeaking = useCallback(() => setStage("speak"), []);

  const upload = useCallback(
    async (session: SpokenSession, chosenTopic: Topic) => {
      setStage("upload");
      setErrorMessage(null);
      setUploadFraction(0);
      const form = buildUploadForm(session.blob, {
        topic: chosenTopic.text,
        topicCategory: chosenTopic.category,
        researchSeconds: thresholds.research_seconds,
        targetSeconds: thresholds.target_seconds,
        recordingDurationMs: session.durationMs,
        introMarkMs: session.marks.introMs,
        conclusionMarkMs: session.marks.conclusionMs,
      });
      try {
        const created = await uploadSession(form, setUploadFraction);
        router.push(`/session/${created.id}/review`);
      } catch {
        setErrorMessage("Saving the recording failed. Your recording is still in memory, so you can retry.");
      }
    },
    [router],
  );

  const handleSpoken = useCallback(
    (session: SpokenSession) => {
      media.release();
      setSpoken(session);
      if (topic) void upload(session, topic);
    },
    [media, topic, upload],
  );

  if (!topic) return <p className="text-slate-400">Loading topic...</p>;

  if (stage === "topic") {
    return (
      <TopicStage topic={topic} onReroll={reroll} onCustom={setTopic} onStart={() => setStage("research")} />
    );
  }

  if (stage === "research") {
    return (
      <ResearchStage
        topic={topic}
        stream={media.stream}
        failure={media.failure}
        notes={notes}
        onNotesChange={setNotes}
        onRetryMedia={media.request}
        onFinished={startSpeaking}
      />
    );
  }

  if (stage === "speak" && media.stream) {
    return <SpeakStage stream={media.stream} onFinished={handleSpoken} onFailed={setErrorMessage} />;
  }

  return (
    <Card className="mx-auto max-w-md space-y-4 text-center">
      <h1 className="text-xl font-semibold">Saving your recording</h1>
      <div className="h-2 overflow-hidden rounded bg-slate-800">
        <div className="h-full bg-sky-500 transition-all" style={{ width: `${Math.round(uploadFraction * 100)}%` }} />
      </div>
      {errorMessage ? (
        <>
          <p className="text-sm text-red-400">{errorMessage}</p>
          {spoken ? <Button onClick={() => void upload(spoken, topic)}>Retry save</Button> : null}
        </>
      ) : null}
    </Card>
  );
}
