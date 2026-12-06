import { describe, expect, it } from "vitest";
import { allItemIds, itemIdsForPass } from "@/lib/config";
import { findUnrated, isValidRating, mergeRatings, pickRatingsFor, selfScore } from "@/lib/scoring";

function ratingsOf(ids: string[], value: number) {
  return Object.fromEntries(ids.map((id) => [id, value]));
}

describe("selfScore", () => {
  it("is 100 when every item is Never", () => {
    expect(selfScore(ratingsOf(itemIdsForPass("audio"), 0), itemIdsForPass("audio"))).toBe(100);
  });

  it("is 0 when every item is Often", () => {
    expect(selfScore(ratingsOf(itemIdsForPass("audio"), 2), itemIdsForPass("audio"))).toBe(0);
  });

  it("is 50 when every item is Sometimes", () => {
    expect(selfScore(ratingsOf(itemIdsForPass("video"), 1), itemIdsForPass("video"))).toBe(50);
  });

  it("rounds according to the formula", () => {
    const ids = itemIdsForPass("video");
    const ratings = { ...ratingsOf(ids, 0), B1: 1 };
    expect(selfScore(ratings, ids)).toBe(100 - Math.round(100 / 18));
  });

  it("applies the formula across all 25 items for the overall score", () => {
    const audio = ratingsOf(itemIdsForPass("audio"), 2);
    const video = ratingsOf(itemIdsForPass("video"), 0);
    const both = ratingsOf(itemIdsForPass("both"), 0);
    const overall = selfScore(mergeRatings([audio, video, both]), allItemIds());
    expect(overall).toBe(100 - Math.round((100 * 20) / 50));
    const averageOfPasses = Math.round(
      (selfScore(audio, itemIdsForPass("audio")) + 100 + 100) / 3,
    );
    expect(overall).not.toBe(averageOfPasses);
  });
});

describe("rating helpers", () => {
  it("finds unrated items", () => {
    expect(findUnrated(["A1", "A2", "A3"], { A2: 0 })).toEqual(["A1", "A3"]);
  });

  it("treats a zero rating as rated", () => {
    expect(findUnrated(["A1"], { A1: 0 })).toEqual([]);
  });

  it("validates allowed ratings", () => {
    expect(isValidRating(0)).toBe(true);
    expect(isValidRating(1)).toBe(true);
    expect(isValidRating(2)).toBe(true);
    expect(isValidRating(3)).toBe(false);
    expect(isValidRating("1")).toBe(false);
  });

  it("picks only ratings that belong to the given items", () => {
    expect(pickRatingsFor(["A1"], { A1: 2, B1: 1 })).toEqual({ A1: 2 });
  });
});
