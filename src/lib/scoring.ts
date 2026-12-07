import type { ChecklistsConfig, PillarId } from "./config";

export type Ratings = Record<string, number>;

export const ratingLabels = ["Missing", "Partly", "Strong"] as const;

export function selfScore(ratings: Ratings, itemIds: string[]): number {
  if (itemIds.length === 0) return 0;
  const total = itemIds.reduce((sum, id) => sum + (ratings[id] ?? 0), 0);
  return Math.round((100 * total) / (2 * itemIds.length));
}

export function manualPillarPct(
  ratings: Ratings,
  checklists: ChecklistsConfig,
  pillar: PillarId,
): number | null {
  const items = checklists.passes.flatMap((p) => p.items.filter((i) => i.pillar === pillar));
  if (items.length === 0) return null;
  let sum = 0;
  for (const item of items) {
    if (ratings[item.id] === undefined) return null;
    sum += ratings[item.id];
  }
  return Math.round(((100 * sum) / (2 * items.length)) * 10) / 10;
}

export function findUnrated(itemIds: string[], ratings: Ratings): string[] {
  return itemIds.filter((id) => ratings[id] === undefined);
}

export function isValidRating(value: unknown): value is number {
  return value === 0 || value === 1 || value === 2;
}

export function pickRatingsFor(itemIds: string[], ratings: Ratings): Ratings {
  const picked: Ratings = {};
  for (const id of itemIds) {
    if (ratings[id] !== undefined) picked[id] = ratings[id];
  }
  return picked;
}

export function mergeRatings(ratingSets: Ratings[]): Ratings {
  return Object.assign({}, ...ratingSets);
}
