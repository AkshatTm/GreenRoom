import { describe, expect, it } from "vitest";
import { allTopics, buildCustomTopic, isValidCategory, parsePlanLine } from "@/lib/topics";

describe("topics and plan line", () => {
  it("loads the 150-topic bank", () => {
    expect(allTopics()).toHaveLength(150);
    expect(allTopics()[0].id).toBe("t001");
    expect(allTopics()[149].id).toBe("t150");
  });

  it("builds custom topics with a required valid category", () => {
    expect(buildCustomTopic("  my topic  ", "Technology")).toEqual({
      id: null,
      text: "my topic",
      category: "Technology",
      source: "custom",
    });
    expect(buildCustomTopic("   ", "Technology")).toBeNull();
    expect(buildCustomTopic("my topic", "Unknown")).toBeNull();
    expect(isValidCategory("Interview")).toBe(true);
    expect(isValidCategory("Custom")).toBe(false);
  });

  it("parses valid plan lines with unicode and ascii arrows", () => {
    const parsed = parsePlanLine(
      "\nPlan: KWA → SPELT + VAP → PEEP | Stance: Cap population impact.\nBody notes",
    );
    expect(parsed.planLine).toBe(
      "Plan: KWA → SPELT + VAP → PEEP | Stance: Cap population impact.",
    );
    expect(parsed.stance).toBe("Cap population impact.");
    expect(parsed.plannedTechniques).toEqual(["KWA", "SPELT", "VAP", "PEEP"]);

    const ascii = parsePlanLine("plan: kwa -> starl -> kwa | stance: Short stance");
    expect(ascii.plannedTechniques).toEqual(["KWA", "STARL"]);
    expect(ascii.stance).toBe("Short stance");
  });

  it("returns empty parsed plan when stance or format is missing", () => {
    expect(parsePlanLine("Plan: KWA -> VAP")).toEqual({
      planLine: null,
      stance: null,
      plannedTechniques: [],
    });
    expect(parsePlanLine("Just some bullet notes")).toEqual({
      planLine: null,
      stance: null,
      plannedTechniques: [],
    });
  });
});
