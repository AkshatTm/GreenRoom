import { describe, expect, it } from "vitest";
import {
  allItemIds,
  candidateFillers,
  defaultChecklists,
  defaultScoring,
  defaultTechniques,
  itemIdsForPass,
  passDefinitions,
  passOrder,
  soundFillers,
  thresholds,
  topicCategoryOrder,
} from "@/lib/config";
import { allTopics } from "@/lib/topics";

describe("config", () => {
  it("loads thresholds with the spec defaults", () => {
    expect(thresholds.research_seconds).toBe(180);
    expect(thresholds.research_seconds_options).toEqual([180, 60]);
    expect(thresholds.target_seconds).toBe(300);
    expect(thresholds.count_in_seconds).toBe(3);
    expect(thresholds.max_recording_seconds).toBe(600);
    expect(thresholds.recording_cap_warning_seconds).toBe(60);
    expect(thresholds.long_pause_seconds).toBe(2);
    expect(thresholds.pauses_over_seconds).toBe(3);
    expect(thresholds.segment_gap_seconds).toBe(0.8);
    expect(thresholds.trend_sessions).toBe(7);
    expect(thresholds.max_topic_skips).toBe(2);
    expect(thresholds.auto_flag_under_seconds).toBe(240);
    expect(thresholds.auto_flag_over_seconds).toBe(330);
    expect(thresholds.playback_speeds).toEqual([0.75, 1, 1.25]);
  });

  it("defines passes in order audio, video, both", () => {
    expect(passOrder).toEqual(["audio", "video", "both"]);
  });

  it("has the 17, 14 and 11 checklist items of Marking Scheme v1", () => {
    expect(itemIdsForPass("audio")).toHaveLength(17);
    expect(itemIdsForPass("video")).toHaveLength(14);
    expect(itemIdsForPass("both")).toHaveLength(11);
    expect(allItemIds()).toHaveLength(42);
    expect(defaultChecklists.scheme_version).toBe(1);
  });

  it("uses unique checklist ids with pass prefixes", () => {
    expect(new Set(allItemIds()).size).toBe(42);
    const prefixes = { audio: "A", video: "B", both: "C" } as const;
    for (const definition of passDefinitions) {
      for (const item of definition.items) {
        expect(item.id.startsWith(prefixes[definition.pass])).toBe(true);
      }
    }
  });

  it("has 150 unique topics across the 10 categories", () => {
    expect(topicCategoryOrder).toHaveLength(10);
    expect(allTopics()).toHaveLength(150);
    expect(new Set(allTopics().map((topic) => topic.id)).size).toBe(150);
    expect(new Set(allTopics().map((topic) => topic.text)).size).toBe(150);
  });

  it("loads techniques and scoring configs", () => {
    expect(defaultTechniques.techniques).toHaveLength(7);
    expect(defaultTechniques.categories).toHaveLength(10);
    expect(defaultScoring.pace_bands).toHaveLength(4);
    expect(soundFillers).toContain("[UM]");
    expect(candidateFillers).toContain("you know");
  });
});
