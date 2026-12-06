import { describe, expect, it } from "vitest";
import { decorateWords, groupWordsIntoLines } from "@/lib/transcript-decorate";

describe("decorateWords", () => {
  it("highlights sound fillers including bracket tokens", () => {
    const res = decorateWords([
      { word: "Um,", start: 0, end: 0.2 },
      { word: "[UM]", start: 0.3, end: 0.5 },
      { word: "hello", start: 0.6, end: 0.9 },
    ]);
    expect(res.map((w) => w.highlight)).toEqual(["sound", "sound", "none"]);
  });

  it("highlights longest candidate filler phrases greedily", () => {
    const res = decorateWords([
      { word: "you", start: 0, end: 0.2 },
      { word: "know", start: 0.25, end: 0.45 },
      { word: "basically", start: 0.5, end: 0.9 },
    ]);
    expect(res.map((w) => w.highlight)).toEqual(["candidate", "candidate", "candidate"]);
  });

  it("highlights consecutive repeats even across sound fillers", () => {
    const res = decorateWords([
      { word: "the", start: 0, end: 0.2 },
      { word: "um", start: 0.25, end: 0.45 },
      { word: "the", start: 0.5, end: 0.7 },
    ]);
    expect(res.map((w) => w.highlight)).toEqual(["none", "sound", "repeat"]);
  });

  it("attaches long pause duration only when gap exceeds threshold", () => {
    const res = decorateWords([
      { word: "first", start: 0, end: 0.5 },
      { word: "second", start: 3.1, end: 3.5 },
      { word: "third", start: 4.0, end: 4.4 },
    ]);
    expect(res[0].pauseAfterSeconds).toBeCloseTo(2.6, 5);
    expect(res[1].pauseAfterSeconds).toBeNull();
    expect(res[2].pauseAfterSeconds).toBeNull();
  });

  it("groups words by provided segments", () => {
    const words = [
      { word: "Hello", start: 0.1, end: 0.4 },
      { word: "world.", start: 0.5, end: 0.8 },
      { word: "Next", start: 2.0, end: 2.3 },
    ];
    const segments = [
      { text: "Hello world.", start: 0.1, end: 0.8 },
      { text: "Next", start: 2.0, end: 2.3 },
    ];
    const lines = groupWordsIntoLines(words, segments);
    expect(lines).toHaveLength(2);
    expect(lines[0].words).toHaveLength(2);
    expect(lines[1].words).toHaveLength(1);
  });

  it("splits fallback lines on sentence punctuation and gaps", () => {
    const words = [
      { word: "One.", start: 0.1, end: 0.4 },
      { word: "Two", start: 0.5, end: 0.7 },
      { word: "Three", start: 1.9, end: 2.2 },
    ];
    const lines = groupWordsIntoLines(words, []);
    expect(lines).toHaveLength(3);
  });

  it("handles empty word arrays", () => {
    expect(decorateWords([])).toEqual([]);
    expect(groupWordsIntoLines([], [])).toEqual([]);
  });

  it("keeps non-filler single words plain", () => {
    const res = decorateWords([{ word: "clarity", start: 1.0, end: 1.5 }]);
    expect(res[0].highlight).toBe("none");
    expect(res[0].pauseAfterSeconds).toBeNull();
  });
});
