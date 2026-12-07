import type { ChecklistItem, PillarDef, PillarId } from "./config";
import { parsePlanLine } from "./topics";

export type PillarGroup = {
  pillar: PillarDef;
  items: ChecklistItem[];
};

export function groupItemsByPillar(
  items: ChecklistItem[],
  pillars: PillarDef[],
): PillarGroup[] {
  const byId = new Map<PillarId, PillarDef>(pillars.map((p) => [p.id, p]));
  const groups: PillarGroup[] = [];
  for (const item of items) {
    const existing = groups.find((g) => g.pillar.id === item.pillar);
    if (existing) {
      existing.items.push(item);
    } else {
      const def = byId.get(item.pillar);
      if (def) {
        groups.push({ pillar: def, items: [item] });
      }
    }
  }
  return groups;
}

export function skipButtonState(skipsLeft: number): {
  label: string;
  disabled: boolean;
} {
  const safe = Math.max(0, skipsLeft);
  return {
    label: `Skip topic · ${safe} left`,
    disabled: safe <= 0,
  };
}

export function planLineStatus(researchNotes: string): {
  valid: boolean;
  message: string;
  techniques: string[];
} {
  const parsed = parsePlanLine(researchNotes);
  if (parsed.planLine && parsed.stance) {
    const summary =
      parsed.plannedTechniques.length > 0
        ? `Plan: ${parsed.plannedTechniques.join(" → ")}`
        : "Plan and stance detected";
    return {
      valid: true,
      message: summary,
      techniques: parsed.plannedTechniques,
    };
  }
  return {
    valid: false,
    message: "Start your notes with: Plan: … | Stance: …",
    techniques: [],
  };
}
