import { z } from "zod";
import thresholdsJson from "../../config/thresholds.json";
import checklistsJson from "../../config/checklists.json";
import topicsJson from "../../config/topics.json";
import fillersSoundJson from "../../config/fillers_sound.json";
import fillersCandidateJson from "../../config/fillers_candidate.json";

const thresholdsSchema = z.object({
  research_seconds: z.number().positive(),
  target_seconds: z.number().positive(),
  amber_warning_seconds: z.number().nonnegative(),
  long_pause_seconds: z.number().positive(),
  max_recording_seconds: z.number().positive(),
  recording_cap_warning_seconds: z.number().nonnegative(),
  playback_speeds: z.array(z.number().positive()).min(1),
  seek_step_seconds: z.number().positive(),
});

const passIdSchema = z.enum(["audio", "video", "both"]);

const checklistsSchema = z.object({
  passes: z
    .array(
      z.object({
        pass: passIdSchema,
        checklist: z.string(),
        title: z.string(),
        items: z.array(z.object({ id: z.string(), label: z.string() })).min(1),
      }),
    )
    .length(3),
});

const topicsSchema = z.object({
  categories: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      topics: z.array(z.string()).min(1),
    }),
  ),
});

const wordListSchema = z.array(z.string());

export type PassId = z.infer<typeof passIdSchema>;
export type PassDefinition = z.infer<typeof checklistsSchema>["passes"][number];
export type ChecklistItem = PassDefinition["items"][number];
export type Thresholds = z.infer<typeof thresholdsSchema>;
export type TopicCategories = z.infer<typeof topicsSchema>["categories"];

export const thresholds = thresholdsSchema.parse(thresholdsJson);
export const passDefinitions = checklistsSchema.parse(checklistsJson).passes;
export const topicCategories = topicsSchema.parse(topicsJson).categories;
export const soundFillers = wordListSchema.parse(fillersSoundJson);
export const candidateFillers = wordListSchema.parse(fillersCandidateJson);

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

export function isPassId(value: string): value is PassId {
  return passIdSchema.safeParse(value).success;
}
