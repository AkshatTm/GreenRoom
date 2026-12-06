import { candidateFillers, soundFillers, thresholds } from "@/lib/config";
import type { TranscriptSegment, WordTiming } from "@/api/types";
import type { DecoratedWord, TranscriptWordHighlight } from "@/components/ui";

function normalizeToken(raw: string): string {
  const lowered = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (lowered.startsWith("[") && lowered.endsWith("]")) {
    return lowered;
  }
  const strippedStart = lowered.replace(/^[^a-z0-9]+/, "");
  const strippedEnd = strippedStart.replace(/[^a-z0-9-]+$/, "");
  return strippedEnd;
}

const soundSet = new Set(soundFillers.map((item) => item.trim().toLowerCase()));
const candidatePhrases = candidateFillers
  .map((item) =>
    item
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean),
  )
  .filter((parts) => parts.length > 0)
  .sort((a, b) => b.length - a.length);

export function decorateWords(words: WordTiming[]): DecoratedWord[] {
  const norms = words.map((w) => normalizeToken(w.word));
  const highlights: TranscriptWordHighlight[] = words.map(() => "none");
  const isSound = norms.map((n) => soundSet.has(n));

  for (let i = 0; i < words.length; i += 1) {
    if (isSound[i]) highlights[i] = "sound";
  }

  const contentIndices: number[] = [];
  for (let i = 0; i < words.length; i += 1) {
    if (!isSound[i] && norms[i].length > 0) {
      contentIndices.push(i);
    }
  }

  for (let c = 1; c < contentIndices.length; c += 1) {
    const prevIdx = contentIndices[c - 1];
    const currIdx = contentIndices[c];
    if (norms[currIdx] === norms[prevIdx]) {
      highlights[currIdx] = "repeat";
    }
  }

  const usedForCandidate = new Set<number>();
  for (let c = 0; c < contentIndices.length; c += 1) {
    if (usedForCandidate.has(c)) continue;
    for (const phrase of candidatePhrases) {
      if (c + phrase.length > contentIndices.length) continue;
      let matches = true;
      for (let k = 0; k < phrase.length; k += 1) {
        if (usedForCandidate.has(c + k) || norms[contentIndices[c + k]] !== phrase[k]) {
          matches = false;
          break;
        }
      }
      if (matches) {
        for (let k = 0; k < phrase.length; k += 1) {
          usedForCandidate.add(c + k);
          const wordIdx = contentIndices[c + k];
          if (highlights[wordIdx] === "none") {
            highlights[wordIdx] = "candidate";
          }
        }
        break;
      }
    }
  }

  return words.map((item, idx) => {
    const next = words[idx + 1];
    const gap = next ? next.start - item.end : 0;
    return {
      word: item.word,
      start: item.start,
      end: item.end,
      highlight: highlights[idx],
      pauseAfterSeconds: gap > thresholds.long_pause_seconds ? gap : null,
    };
  });
}

export type DecoratedLine = {
  start: number;
  words: DecoratedWord[];
};

export function groupWordsIntoLines(
  words: WordTiming[],
  segments: TranscriptSegment[],
): DecoratedLine[] {
  const decorated = decorateWords(words);
  if (decorated.length === 0) return [];

  if (segments.length > 0) {
    const lines: DecoratedLine[] = [];
    let cursor = 0;
    for (const segment of segments) {
      const bucket: DecoratedWord[] = [];
      while (cursor < decorated.length && decorated[cursor].start <= segment.end + 0.08) {
        bucket.push(decorated[cursor]);
        cursor += 1;
      }
      if (bucket.length > 0) {
        lines.push({ start: bucket[0].start, words: bucket });
      }
    }
    if (cursor < decorated.length) {
      const remainder = decorated.slice(cursor);
      lines.push({ start: remainder[0].start, words: remainder });
    }
    if (lines.length > 0) return lines;
  }

  const lines: DecoratedLine[] = [];
  let current: DecoratedWord[] = [];
  for (let i = 0; i < decorated.length; i += 1) {
    const token = decorated[i];
    current.push(token);
    const next = decorated[i + 1];
    const endsSentence = /[.!?]$/.test(token.word.trim());
    const longGap = next ? next.start - token.end > thresholds.segment_gap_seconds : false;
    if (endsSentence || longGap || !next) {
      lines.push({ start: current[0].start, words: current });
      current = [];
    }
  }
  return lines;
}
