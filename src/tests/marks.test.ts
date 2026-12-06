import { describe, expect, it } from "vitest";
import { applyMark, areMarksValid, describeMarks, emptyMarks, markKindForKey } from "@/lib/marks";

describe("markKindForKey", () => {
  it("maps i and c in either case", () => {
    expect(markKindForKey("i")).toBe("intro");
    expect(markKindForKey("I")).toBe("intro");
    expect(markKindForKey("c")).toBe("conclusion");
    expect(markKindForKey("C")).toBe("conclusion");
  });

  it("ignores other keys", () => {
    expect(markKindForKey("x")).toBeNull();
    expect(markKindForKey("Enter")).toBeNull();
  });
});

describe("applyMark", () => {
  it("stores the intro mark in milliseconds", () => {
    expect(applyMark(emptyMarks, "intro", 48000.4)).toEqual({ introMs: 48000, conclusionMs: null });
  });

  it("stores the conclusion mark without touching the intro", () => {
    const withIntro = applyMark(emptyMarks, "intro", 1000);
    expect(applyMark(withIntro, "conclusion", 240000)).toEqual({ introMs: 1000, conclusionMs: 240000 });
  });

  it("keeps the latest press", () => {
    const first = applyMark(emptyMarks, "intro", 1000);
    expect(applyMark(first, "intro", 5000).introMs).toBe(5000);
  });

  it("does not mutate the previous marks", () => {
    applyMark(emptyMarks, "intro", 1000);
    expect(emptyMarks.introMs).toBeNull();
  });
});

describe("areMarksValid", () => {
  it("accepts in-order or partial marks", () => {
    expect(areMarksValid(emptyMarks)).toBe(true);
    expect(areMarksValid({ introMs: 10000, conclusionMs: null })).toBe(true);
    expect(areMarksValid({ introMs: null, conclusionMs: 200000 })).toBe(true);
    expect(areMarksValid({ introMs: 10000, conclusionMs: 200000 })).toBe(true);
  });

  it("flags conclusion before intro as invalid", () => {
    expect(areMarksValid({ introMs: 120000, conclusionMs: 60000 })).toBe(false);
  });
});

describe("describeMarks", () => {
  it("describes both marks", () => {
    expect(describeMarks({ introMs: 48000, conclusionMs: 245000 })).toEqual([
      "Intro ended at 0:48",
      "Conclusion started at 4:05",
    ]);
  });

  it("returns nothing when no marks exist", () => {
    expect(describeMarks(emptyMarks)).toEqual([]);
  });
});
