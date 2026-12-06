import { describe, expect, it } from "vitest";
import {
  allItemIds,
  candidateFillers,
  itemIdsForPass,
  passDefinitions,
  passOrder,
  soundFillers,
  thresholds,
  topicCategories,
} from "@/lib/config";
import { allTopics } from "@/lib/topics";

describe("config", () => {
  it("loads thresholds with the spec defaults", () => {
    expect(thresholds.research_seconds).toBe(180);
    expect(thresholds.target_seconds).toBe(300);
    expect(thresholds.count_in_seconds).toBe(3);
    expect(thresholds.max_recording_seconds).toBe(600);
    expect(thresholds.recording_cap_warning_seconds).toBe(60);
    expect(thresholds.long_pause_seconds).toBe(2);
    expect(thresholds.segment_gap_seconds).toBe(0.8);
    expect(thresholds.trend_sessions).toBe(7);
    expect(thresholds.playback_speeds).toEqual([0.75, 1, 1.25]);
  });

  it("defines passes in order audio, video, both", () => {
    expect(passOrder).toEqual(["audio", "video", "both"]);
  });

  it("has the 10, 9 and 6 checklist items of the spec", () => {
    expect(itemIdsForPass("audio")).toHaveLength(10);
    expect(itemIdsForPass("video")).toHaveLength(9);
    expect(itemIdsForPass("both")).toHaveLength(6);
    expect(allItemIds()).toHaveLength(25);
  });

  it("uses unique checklist ids", () => {
    expect(new Set(allItemIds()).size).toBe(25);
  });

  it("keeps checklist ids prefixed by their checklist letter", () => {
    for (const definition of passDefinitions) {
      for (const item of definition.items) expect(item.id.startsWith(definition.checklist)).toBe(true);
    }
  });

  it("has at least 150 topics across six categories", () => {
    expect(topicCategories).toHaveLength(6);
    expect(allTopics().length).toBeGreaterThanOrEqual(150);
  });

  it("has unique topics", () => {
    const texts = allTopics().map((topic) => topic.text);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it("loads filler lists", () => {
    expect(soundFillers).toContain("[UM]");
    expect(candidateFillers).toContain("you know");
  });
});
