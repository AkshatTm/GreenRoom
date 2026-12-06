import { describe, expect, it } from "vitest";
import { buildCustomTopic, filterTopicsByRecent, flattenTopics, pickTopic } from "@/lib/topics";

const topics = flattenTopics([
  { id: "a", label: "Alpha", topics: ["one", "two", "three"] },
  { id: "b", label: "Beta", topics: ["four"] },
]);

describe("topics", () => {
  it("flattens topics with their category labels", () => {
    expect(topics).toHaveLength(4);
    expect(topics[3]).toEqual({ text: "four", category: "Beta" });
  });

  it("picks by the random value", () => {
    expect(pickTopic(topics, null, () => 0).text).toBe("one");
    expect(pickTopic(topics, null, () => 0.99).text).toBe("four");
  });

  it("never rerolls to the current topic", () => {
    for (let step = 0; step < 20; step += 1) {
      const next = pickTopic(topics, topics[0], () => step / 20);
      expect(next.text).not.toBe("one");
    }
  });

  it("returns the only topic when there is no alternative", () => {
    expect(pickTopic([topics[0]], topics[0], () => 0.5).text).toBe("one");
  });

  it("excludes topics used recently unless all are used", () => {
    const filtered = filterTopicsByRecent(topics, ["one", "FOUR"]);
    expect(filtered.map((t) => t.text)).toEqual(["two", "three"]);
    const fallback = filterTopicsByRecent(topics, ["one", "two", "three", "four"]);
    expect(fallback).toHaveLength(4);
  });

  it("builds custom topics from trimmed text", () => {
    expect(buildCustomTopic("  my topic  ")).toEqual({ text: "my topic", category: "Custom" });
  });

  it("rejects empty custom topics", () => {
    expect(buildCustomTopic("   ")).toBeNull();
  });
});
