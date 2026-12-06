import { describe, expect, it } from "vitest";
import { isPassUnlocked, nextStep, playerModeFor, stepOrder } from "@/lib/review-flow";
import { formatDurationMs, formatOneDecimal, formatStatusLabel, parseByteRange } from "@/lib/format";

describe("review flow", () => {
  it("starts at the audio pass", () => {
    expect(nextStep([], false)).toBe("audio");
  });

  it("advances in order", () => {
    expect(nextStep(["audio"], false)).toBe("video");
    expect(nextStep(["audio", "video"], false)).toBe("both");
  });

  it("goes to the focus check after all passes", () => {
    expect(nextStep(["audio", "video", "both"], false)).toBe("focus");
    expect(nextStep(["audio", "video", "both"], true)).toBe("done");
  });

  it("unlocks a pass only after earlier passes", () => {
    expect(isPassUnlocked("audio", [])).toBe(true);
    expect(isPassUnlocked("video", [])).toBe(false);
    expect(isPassUnlocked("video", ["audio"])).toBe(true);
    expect(isPassUnlocked("both", ["audio"])).toBe(false);
    expect(isPassUnlocked("both", ["audio", "video"])).toBe(true);
  });

  it("lists the stepper order", () => {
    expect(stepOrder()).toEqual(["audio", "video", "both", "focus"]);
  });

  it("hides video in audio mode, mutes in video mode, and shows both normally", () => {
    expect(playerModeFor("audio")).toEqual({ videoHidden: true, videoMuted: false });
    expect(playerModeFor("video")).toEqual({ videoHidden: false, videoMuted: true });
    expect(playerModeFor("both")).toEqual({ videoHidden: false, videoMuted: false });
  });
});

describe("parseByteRange", () => {
  it("returns null without a header", () => {
    expect(parseByteRange(null, 1000)).toBeNull();
  });

  it("parses explicit ranges", () => {
    expect(parseByteRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
  });

  it("parses open ended ranges", () => {
    expect(parseByteRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 });
  });

  it("parses suffix ranges", () => {
    expect(parseByteRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
  });

  it("clamps the end to the file size", () => {
    expect(parseByteRange("bytes=900-5000", 1000)).toEqual({ start: 900, end: 999 });
  });

  it("rejects out of range or malformed headers", () => {
    expect(parseByteRange("bytes=2000-", 1000)).toBe("invalid");
    expect(parseByteRange("bytes=-", 1000)).toBe("invalid");
    expect(parseByteRange("items=0-1", 1000)).toBe("invalid");
  });
});

describe("format helpers", () => {
  it("formats durations and decimals with n/a fallback", () => {
    expect(formatDurationMs(125000)).toBe("2:05");
    expect(formatDurationMs(null)).toBe("n/a");
    expect(formatOneDecimal(142.36)).toBe("142.4");
    expect(formatOneDecimal(undefined)).toBe("n/a");
  });

  it("maps status values to human labels", () => {
    expect(formatStatusLabel("recorded")).toBe("Recorded");
    expect(formatStatusLabel("processing")).toBe("Processing");
    expect(formatStatusLabel("processed")).toBe("Ready to review");
    expect(formatStatusLabel("reviewed")).toBe("Reviewed");
    expect(formatStatusLabel("exported")).toBe("Exported");
    expect(formatStatusLabel("error")).toBe("Failed");
  });
});
