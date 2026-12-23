import { describe, expect, it } from "vitest";
import {
  capState,
  countdownState,
  effectiveRecordingCapSeconds,
  elapsedTimerState,
  formatClock,
} from "@/lib/timer";

describe("formatClock", () => {
  it("formats minutes and padded seconds", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(300)).toBe("5:00");
  });

  it("never shows negative time", () => {
    expect(formatClock(-4)).toBe("0:00");
  });
});

describe("countdownState", () => {
  it("is normal while plenty of time remains", () => {
    expect(countdownState(0, 300, 30)).toEqual({ label: "5:00", phase: "normal", isOvertime: false });
  });

  it("stays normal just before the amber threshold", () => {
    expect(countdownState(269, 300, 30).phase).toBe("normal");
    expect(countdownState(270, 300, 30).phase).toBe("amber");
  });

  it("turns amber at 0:30 left", () => {
    expect(countdownState(270, 300, 30)).toEqual({ label: "0:30", phase: "amber", isOvertime: false });
  });

  it("turns red at 0:00", () => {
    expect(countdownState(300, 300, 30)).toEqual({ label: "0:00", phase: "red", isOvertime: false });
  });

  it("keeps counting overtime", () => {
    expect(countdownState(365, 300, 30)).toEqual({ label: "+1:05", phase: "red", isOvertime: true });
  });
});

describe("capState", () => {
  it("is ok before the warning window", () => {
    expect(capState(539, 600, 60)).toBe("ok");
  });

  it("warns one minute before the cap", () => {
    expect(capState(540, 600, 60)).toBe("warning");
  });

  it("is capped at the limit", () => {
    expect(capState(600, 600, 60)).toBe("capped");
  });
});

describe("elapsedTimerState", () => {
  it("formats elapsed time in normal phase without overtime", () => {
    expect(elapsedTimerState(0)).toEqual({ label: "0:00", phase: "normal", isOvertime: false });
    expect(elapsedTimerState(125)).toEqual({ label: "2:05", phase: "normal", isOvertime: false });
  });
});

describe("effectiveRecordingCapSeconds", () => {
  it("disables recording cap when speaking target is null or non-positive", () => {
    expect(effectiveRecordingCapSeconds(null, 600)).toBe(0);
    expect(effectiveRecordingCapSeconds(0, 600)).toBe(0);
    expect(effectiveRecordingCapSeconds(-5, 600)).toBe(0);
  });

  it("uses at least defaultCapSeconds or targetSeconds + 300", () => {
    expect(effectiveRecordingCapSeconds(180, 600)).toBe(600);
    expect(effectiveRecordingCapSeconds(300, 600)).toBe(600);
    expect(effectiveRecordingCapSeconds(420, 600)).toBe(720);
    expect(effectiveRecordingCapSeconds(600, 600)).toBe(900);
  });
});
