import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { formatClock } from "@/lib/timer";

export function insertTimestampAtCursor(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  currentTimeSeconds: number,
): { nextValue: string; nextCursor: number } {
  const stamp = `[${formatClock(Math.max(0, Math.floor(currentTimeSeconds)))}] `;
  const before = value.slice(0, selectionStart);
  const after = value.slice(selectionEnd);
  return {
    nextValue: `${before}${stamp}${after}`,
    nextCursor: selectionStart + stamp.length,
  };
}

const noteLabels: Record<string, string> = {
  queen: "Queen notes",
  prince: "Prince notes",
  princess: "Princess notes",
  general: "General notes",
};

type NotesGroupProps = {
  pillars: string[];
  values: Record<string, string>;
  currentTimeSeconds: number;
  disabled?: boolean;
  onChange: (pillar: string, value: string) => void;
};

export function NotesGroup({
  pillars,
  values,
  currentTimeSeconds,
  disabled = false,
  onChange,
}: NotesGroupProps) {
  const refs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const autoResize = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(200, Math.max(72, el.scrollHeight))}px`;
  };

  useLayoutEffect(() => {
    Object.values(refs.current).forEach(autoResize);
  }, [values]);

  const handleKeyDown = (pillar: string, event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled) return;
    if (event.altKey && event.key.toLowerCase() === "t") {
      event.preventDefault();
      const el = event.currentTarget;
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      const { nextValue, nextCursor } = insertTimestampAtCursor(
        el.value,
        start,
        end,
        currentTimeSeconds,
      );
      onChange(pillar, nextValue);
      window.requestAnimationFrame(() => {
        const target = refs.current[pillar];
        if (target) {
          target.selectionStart = nextCursor;
          target.selectionEnd = nextCursor;
          autoResize(target);
        }
      });
    }
  };

  return (
    <div className="flex flex-col gap-4 px-4 pt-6 pb-4">
      {pillars.map((pillar) => {
        const label = noteLabels[pillar] ?? `${pillar} notes`;
        const text = values[pillar] ?? "";
        return (
          <label key={pillar} className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-text-muted">{label}</span>
            <textarea
              ref={(el) => {
                refs.current[pillar] = el;
              }}
              value={text}
              disabled={disabled}
              onChange={(event) => {
                onChange(pillar, event.target.value);
                autoResize(event.currentTarget);
              }}
              onKeyDown={(event) => handleKeyDown(pillar, event)}
              placeholder={
                disabled
                  ? "No notes"
                  : "Add m:ss timestamps for anything the checklist doesn't cover."
              }
              rows={3}
              className="min-h-[72px] max-h-[200px] w-full resize-none overflow-y-auto rounded-control border border-border bg-bg p-2.5 text-[14px] leading-relaxed text-text placeholder:text-text-faint disabled:opacity-60"
            />
          </label>
        );
      })}
    </div>
  );
}
