import { defaultTopics, topicCategoryOrder, type TopicEntry } from "./config";

export type Topic = {
  id: string | null;
  text: string;
  category: string;
  source: "bank" | "custom" | "repeat";
  repeatOfSessionId?: string | null;
  repeatOfSessionNumber?: number | null;
};

export type ParsedPlan = {
  planLine: string | null;
  stance: string | null;
  plannedTechniques: string[];
};

const techniqueIds = ["KWA", "SPELT", "SCAMPER", "POPBEANS", "VAP", "PEEP", "STARL"] as const;

export function allTopics(): TopicEntry[] {
  return defaultTopics;
}

export function isValidCategory(category: string): boolean {
  return (topicCategoryOrder as readonly string[]).includes(category);
}

export function buildCustomTopic(input: string, category: string): Topic | null {
  const text = input.trim();
  if (text.length === 0 || !isValidCategory(category)) return null;
  return {
    id: null,
    text,
    category,
    source: "custom",
  };
}

export function parsePlanLine(researchNotes: string): ParsedPlan {
  const firstLine = researchNotes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) {
    return { planLine: null, stance: null, plannedTechniques: [] };
  }
  const match = firstLine.match(/^\s*plan\s*:\s*(.+?)\s*\|\s*stance\s*:\s*(.+?)\s*$/i);
  if (!match) {
    return { planLine: null, stance: null, plannedTechniques: [] };
  }
  const planPart = match[1].replace(/->/g, "→").trim();
  const stancePart = match[2].trim();
  if (!planPart || !stancePart) {
    return { planLine: null, stance: null, plannedTechniques: [] };
  }
  const tokens = planPart.split(/[^A-Za-z0-9]+/).filter((t) => t.length > 0);
  const seen = new Set<string>();
  const plannedTechniques: string[] = [];
  for (const token of tokens) {
    const upper = token.toUpperCase();
    if ((techniqueIds as readonly string[]).includes(upper) && !seen.has(upper)) {
      seen.add(upper);
      plannedTechniques.push(upper);
    }
  }
  return {
    planLine: firstLine,
    stance: stancePart,
    plannedTechniques,
  };
}
