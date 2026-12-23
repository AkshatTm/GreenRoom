import { cn } from "@/lib/format";
import { formatClock } from "@/lib/timer";

export type TranscriptWordHighlight = "none" | "sound" | "candidate" | "repeat";

export type DecoratedWord = {
  word: string;
  start: number;
  end: number;
  highlight: TranscriptWordHighlight;
  pauseAfterSeconds: number | null;
};

type TranscriptLineProps = {
  startSeconds: number;
  words: DecoratedWord[];
  activeTimeSeconds: number;
  onSeek: (seconds: number) => void;
};

const highlightClasses: Record<TranscriptWordHighlight, string> = {
  none: "",
  sound: "rounded-[3px] bg-hl-sound px-1",
  candidate: "underline decoration-hl-candidate decoration-dotted decoration-2 underline-offset-4",
  repeat: "rounded-[3px] outline outline-1 outline-hl-repeat px-0.5",
};

export function TranscriptLine({
  startSeconds,
  words,
  activeTimeSeconds,
  onSeek,
}: TranscriptLineProps) {
  return (
    <div className="flex items-baseline gap-3 py-1.5">
      <button
        type="button"
        onClick={() => onSeek(startSeconds)}
        aria-label={`Play from ${formatClock(startSeconds)}`}
        className="tabular-nums min-h-10 w-10 shrink-0 cursor-pointer self-start rounded-control border-0 bg-transparent p-0 text-left text-[12px] text-text-faint hover:text-cue md:min-h-0"
      >
        {formatClock(startSeconds)}
      </button>
      <p className="m-0 min-w-0 flex-1 break-words leading-[1.65] text-text">
        {words.map((item, idx) => {
          const isCurrent =
            activeTimeSeconds >= item.start && activeTimeSeconds <= item.end;
          return (
            <span key={`${item.start}-${idx}`}>
              <button
                type="button"
                onClick={() => onSeek(item.start)}
                className={cn(
                  "inline cursor-pointer border-0 p-0 text-left text-[14px] leading-inherit transition-colors duration-[var(--dur-fast)] hover:text-cue-strong",
                  item.highlight === "sound" ? highlightClasses.sound : "bg-transparent",
                  item.highlight !== "sound" && highlightClasses[item.highlight],
                  isCurrent ? "text-cue font-medium" : "text-text",
                )}
              >
                {item.word}
              </button>{" "}
              {item.pauseAfterSeconds !== null && (
                <span className="tabular-nums mx-1 inline-flex items-center rounded-control bg-hl-pause-bg px-1.5 py-0.5 text-[12px] text-text-muted">
                  {item.pauseAfterSeconds.toFixed(1)} s
                </span>
              )}
            </span>
          );
        })}
      </p>
    </div>
  );
}
