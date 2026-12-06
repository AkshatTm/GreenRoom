import thresholdsJson from "@config/thresholds.json";
import checklistsJson from "@config/checklists.json";
import topicsJson from "@config/topics.json";
import fillersSoundJson from "@config/fillers_sound.json";
import fillersCandidateJson from "@config/fillers_candidate.json";

export type PassId = "audio" | "video" | "both";

export type ChecklistItem = {
  id: string;
  label: string;
};

export type PassDefinition = {
  pass: PassId;
  checklist: string;
  title: string;
  items: ChecklistItem[];
};

export type Thresholds = {
  research_seconds: number;
  target_seconds: number;
  count_in_seconds: number;
  amber_warning_seconds: number;
  long_pause_seconds: number;
  segment_gap_seconds: number;
  max_recording_seconds: number;
  recording_cap_warning_seconds: number;
  playback_speeds: number[];
  seek_step_seconds: number;
  trend_sessions: number;
};

export type TopicCategory = {
  id: string;
  label: string;
  topics: string[];
};

export type TopicCategories = TopicCategory[];

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function validateThresholds(raw: unknown): Thresholds {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid thresholds config");
  }
  const obj = raw as Record<string, unknown>;
  const positiveKeys = [
    "research_seconds",
    "target_seconds",
    "count_in_seconds",
    "long_pause_seconds",
    "segment_gap_seconds",
    "max_recording_seconds",
    "seek_step_seconds",
    "trend_sessions",
  ] as const;
  for (const key of positiveKeys) {
    if (!isPositiveNumber(obj[key])) {
      throw new Error(`Threshold ${key} must be a positive number`);
    }
  }
  const nonNegKeys = ["amber_warning_seconds", "recording_cap_warning_seconds"] as const;
  for (const key of nonNegKeys) {
    if (!isNonNegativeNumber(obj[key])) {
      throw new Error(`Threshold ${key} must be a non-negative number`);
    }
  }
  if (
    !Array.isArray(obj.playback_speeds) ||
    obj.playback_speeds.length === 0 ||
    !obj.playback_speeds.every(isPositiveNumber)
  ) {
    throw new Error("Threshold playback_speeds must be a non-empty array of positive numbers");
  }
  return raw as Thresholds;
}

export function isPassId(value: string): value is PassId {
  return value === "audio" || value === "video" || value === "both";
}

function validateChecklists(raw: unknown): PassDefinition[] {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid checklists config");
  }
  const passes = (raw as { passes?: unknown }).passes;
  if (!Array.isArray(passes) || passes.length !== 3) {
    throw new Error("Checklists must define exactly 3 passes");
  }
  for (const entry of passes) {
    if (!entry || typeof entry !== "object") {
      throw new Error("Invalid pass entry");
    }
    const candidate = entry as Record<string, unknown>;
    if (
      typeof candidate.pass !== "string" ||
      !isPassId(candidate.pass) ||
      typeof candidate.checklist !== "string" ||
      typeof candidate.title !== "string" ||
      !Array.isArray(candidate.items) ||
      candidate.items.length === 0
    ) {
      throw new Error("Invalid pass definition");
    }
  }
  return passes as PassDefinition[];
}

function validateTopicCategories(raw: unknown): TopicCategories {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid topics config");
  }
  const categories = (raw as { categories?: unknown }).categories;
  if (!Array.isArray(categories) || categories.length === 0) {
    throw new Error("Topics must define categories");
  }
  return categories as TopicCategories;
}

function validateWordList(raw: unknown): string[] {
  if (!Array.isArray(raw) || !raw.every((item) => typeof item === "string")) {
    throw new Error("Invalid filler word list");
  }
  return raw;
}

export const thresholds: Thresholds = validateThresholds(thresholdsJson);
export const passDefinitions: PassDefinition[] = validateChecklists(checklistsJson);
export const topicCategories: TopicCategories = validateTopicCategories(topicsJson);
export const soundFillers: string[] = validateWordList(fillersSoundJson);
export const candidateFillers: string[] = validateWordList(fillersCandidateJson);

export const passOrder: PassId[] = passDefinitions.map((definition) => definition.pass);

export function passDefinition(pass: PassId): PassDefinition {
  const definition = passDefinitions.find((candidate) => candidate.pass === pass);
  if (!definition) throw new Error(`Unknown pass ${pass}`);
  return definition;
}

export function itemIdsForPass(pass: PassId): string[] {
  return passDefinition(pass).items.map((item) => item.id);
}

export function allItemIds(): string[] {
  return passDefinitions.flatMap((definition) => definition.items.map((item) => item.id));
}
