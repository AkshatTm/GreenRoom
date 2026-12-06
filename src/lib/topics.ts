import { topicCategories, type TopicCategories } from "./config";

export type Topic = { text: string; category: string };

export const customCategoryLabel = "Custom";

export function flattenTopics(categories: TopicCategories): Topic[] {
  return categories.flatMap((category) =>
    category.topics.map((text) => ({ text, category: category.label })),
  );
}

export function allTopics(): Topic[] {
  return flattenTopics(topicCategories);
}

export function filterTopicsByRecent(
  topics: Topic[],
  recentTopicTexts: string[],
): Topic[] {
  const recentSet = new Set(recentTopicTexts.map((t) => t.trim().toLowerCase()));
  const fresh = topics.filter((topic) => !recentSet.has(topic.text.trim().toLowerCase()));
  return fresh.length > 0 ? fresh : topics;
}

export function pickTopic(
  topics: Topic[],
  current: Topic | null,
  random: () => number = Math.random,
): Topic {
  const candidates = topics.filter((topic) => topic.text !== current?.text);
  const pool = candidates.length > 0 ? candidates : topics;
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index];
}

export function buildCustomTopic(input: string): Topic | null {
  const text = input.trim();
  if (text.length === 0) return null;
  return { text, category: customCategoryLabel };
}
