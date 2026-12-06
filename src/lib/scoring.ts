export type Ratings = Record<string, number>;

export const ratingLabels = ["Never", "Sometimes", "Often"] as const;

export function selfScore(ratings: Ratings, itemIds: string[]): number {
  const total = itemIds.reduce((sum, id) => sum + (ratings[id] ?? 0), 0);
  return 100 - Math.round((100 * total) / (2 * itemIds.length));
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
