import thresholdsJson from "@config/thresholds.json";
import checklistsJson from "@config/checklists.json";
import techniquesJson from "@config/techniques.json";
import scoringJson from "@config/scoring.json";
import topicsJson from "@config/topics.json";
import fillersSoundJson from "@config/fillers_sound.json";
import fillersCandidateJson from "@config/fillers_candidate.json";

export type PassId = "audio" | "video" | "both";
export type PillarId = "queen" | "prince" | "princess";

export type ScaleOption = {
  value: number;
  label: string;
};

export type PillarDef = {
  id: PillarId;
  label: string;
  icon: string;
};

export type ChecklistItem = {
  id: string;
  pillar: PillarId;
  label: string;
  check: string;
  anchor_0: string;
  anchor_2: string;
};

export type RedFlagDef = {
  id: string;
  label: string;
  auto: "speaking_under" | "speaking_over" | null;
};

export type PassDefinition = {
  pass: PassId;
  title: string;
  instruction: string;
  items: ChecklistItem[];
  red_flags: RedFlagDef[];
  notes: string[];
};

export type ChecklistsConfig = {
  scheme_version: number;
  scale: ScaleOption[];
  pillars: PillarDef[];
  passes: PassDefinition[];
};

export type TechniqueDef = {
  id: string;
  stands_for: string;
  best_for: string;
  done_right: string;
  misuse: string;
};

export type CategoryTechniqueRow = {
  category: string;
  opening: string;
  body_primary: string;
  body_secondary: string;
  points: string;
  note: string;
};

export type TechniquesConfig = {
  scheme_version: number;
  techniques: TechniqueDef[];
  categories: CategoryTechniqueRow[];
  layering_rule: string;
};

export type ScoringConfig = {
  scheme_version: number;
  pace_bands: Array<{ score: number; ranges: Array<[number, number]> }>;
  um_uh_max_per_band: number[];
  repeats_false_starts_max_per_band: number[];
  crutch_max_per_band: number[];
  long_pause_bands: Array<{ score: number; max: number }>;
  timekeeper: {
    duration: Array<{ points: number; ranges: Array<[number, number]> }>;
    section_min_seconds: number;
    section_max_seconds: number;
  };
};

export type Thresholds = {
  research_seconds: number;
  research_seconds_options: number[];
  target_seconds: number;
  count_in_seconds: number;
  amber_warning_seconds: number;
  long_pause_seconds: number;
  pauses_over_seconds: number;
  segment_gap_seconds: number;
  max_recording_seconds: number;
  recording_cap_warning_seconds: number;
  playback_speeds: number[];
  seek_step_seconds: number;
  trend_sessions: number;
  max_topic_skips: number;
  auto_flag_under_seconds: number;
  auto_flag_over_seconds: number;
};

export type TopicEntry = {
  id: string;
  category: string;
  text: string;
};

export type RubricBundle = {
  thresholds: Thresholds;
  checklists: ChecklistsConfig;
  techniques: TechniquesConfig;
  scoring: ScoringConfig;
  fillersSound: string[];
  fillersCandidate: string[];
  categories: string[];
};

export const topicCategoryOrder = [
  "Interview",
  "Technology",
  "Current affairs",
  "Politics & governance",
  "Environment & nature",
  "Social",
  "Business & economy",
  "Education & youth",
  "Abstract",
  "Proverbs & philosophy",
] as const;

export function isPassId(value: string): value is PassId {
  return value === "audio" || value === "video" || value === "both";
}

export const defaultThresholds: Thresholds = thresholdsJson as Thresholds;
export const defaultChecklists: ChecklistsConfig = checklistsJson as ChecklistsConfig;
export const defaultTechniques: TechniquesConfig = techniquesJson as TechniquesConfig;
export const defaultScoring: ScoringConfig = scoringJson as ScoringConfig;
export const defaultTopics: TopicEntry[] = topicsJson as TopicEntry[];
export const defaultSoundFillers: string[] = fillersSoundJson as string[];
export const defaultCandidateFillers: string[] = fillersCandidateJson as string[];

export const defaultRubric: RubricBundle = {
  thresholds: defaultThresholds,
  checklists: defaultChecklists,
  techniques: defaultTechniques,
  scoring: defaultScoring,
  fillersSound: defaultSoundFillers,
  fillersCandidate: defaultCandidateFillers,
  categories: [...topicCategoryOrder],
};

export const thresholds: Thresholds = defaultThresholds;
export const passDefinitions: PassDefinition[] = defaultChecklists.passes;
export const soundFillers: string[] = defaultSoundFillers;
export const candidateFillers: string[] = defaultCandidateFillers;
export const passOrder: PassId[] = ["audio", "video", "both"];

export function passDefinition(
  pass: PassId,
  checklists: ChecklistsConfig = defaultChecklists,
): PassDefinition {
  const definition = checklists.passes.find((candidate) => candidate.pass === pass);
  if (!definition) throw new Error(`Unknown pass ${pass}`);
  return definition;
}

export function itemIdsForPass(
  pass: PassId,
  checklists: ChecklistsConfig = defaultChecklists,
): string[] {
  return passDefinition(pass, checklists).items.map((item) => item.id);
}

export function allItemIds(checklists: ChecklistsConfig = defaultChecklists): string[] {
  return checklists.passes.flatMap((definition) => definition.items.map((item) => item.id));
}

export function allChecklistItems(checklists: ChecklistsConfig = defaultChecklists): ChecklistItem[] {
  return checklists.passes.flatMap((definition) => definition.items);
}
